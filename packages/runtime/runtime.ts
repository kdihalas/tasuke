import { mcpServers } from "@tasuke/mcp/index.ts";
import {
  jev,
  routing,
  unavailable,
  type JevOptions,
} from "@tasuke/decisions/index.ts";
import { identityStore } from "@tasuke/agents/identity.ts";
import { dirname } from "node:path";
import { database } from "@tasuke/database/index.ts";
import { extension } from "@tasuke/tools/index.ts";
import { seed } from "@tasuke/skills/index.ts";
import { decision } from "@tasuke/permissions/index.ts";
import { tracer } from "@tasuke/observability/index.ts";
import type { TaskId } from "@earendil-works/pi-durable";
import {
  BACKGROUND_CONTEXT as ctx,
  withAbortSignal,
} from "@earendil-works/chord/context";
import { createModels, type CreateModelsOptions, type Provider } from "@earendil-works/pi-ai/models";
import {
  type LiveState,
  AssistantEntry,
  createRegistry,
  Harness,
} from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";

export async function openAssistant(
  path: string,
  provider: Provider,
  model: { provider: string; modelId: string },
  options?: JevOptions,
  credentials?: CreateModelsOptions["credentials"],
) {
  const decide = jev(options);
  const servers = mcpServers();
  const identity = identityStore(dirname(path));
  const db = database(path + ".app.sqlite");
  seed(db);
  db.prepare(
    "UPDATE approvals SET status='pending' WHERE status='sending'",
  ).run();
  db.prepare(
    "UPDATE sandboxes SET state='cleanup_needed' WHERE state IN ('running','creating')",
  ).run();
  const registry = createRegistry();
  let owner = -1;
  const router = routing(db, decide);
  const assistantTools = extension(db, () => owner, identity, router, servers);
  registry.install(assistantTools);
  const readers = assistantTools.tools!.filter(
    (t) => t.name === "read_skill" || t.name === "list_skills",
  );
  const configured = new Set<number>();
  const models = createModels({ credentials });
  models.setProvider(provider);
  // Pi Durable 1.10 reports beforeRequest failures and continues. Guard the
  // generation dispatch using a one-use object identity, never prompt text.
  // Internal journal compaction uses completeSimple without generation hooks.
  const dispatch = models.streamSimple.bind(models);
  models.completeSimple = (model, context, options) =>
    dispatch(model, context, options).result();
  models.streamSimple = (model, context, options) => {
    const latest = context.messages.findLast((m) => m.role === "user");
    if (latest && router.allowed.delete(latest))
      return dispatch(model, context, options);
    // Pi converts request setup failures into terminal stream errors.
    return dispatch(model, context, {
      ...options,
      transformHeaders: () => {
        throw Error(unavailable);
      },
    });
  };
  const storage = await openNodeSqliteStorage(path);
  const harness = await Harness.open(storage, { models, registry }, ctx);
  try {
    const primary = await harness.root(ctx, { agent: { model } });
    owner = primary.id;
    await primary.configure({ model, maxTurns: 12 }, ctx);
    for (const row of db.prepare(
      "SELECT id,task FROM approvals WHERE status='pending' AND tool IN ('list_mcp','call_mcp')",
    ).all()) {
      await harness.signal(Number(row.task) as TaskId, decision, String(row.id), { allow: false }, ctx);
      db.prepare("UPDATE approvals SET status='closed' WHERE id=?").run(row.id);
    }
    harness.resume();
    return {
      routingError: unavailable,
      mcpNames: servers.names,
      db,
      identity,
      async decide(id: string, allow: boolean, actor: string) {
        const row = db
          .prepare(
            "UPDATE approvals SET status='sending',actor=? WHERE id=? AND status='pending' AND expires>? AND conversation=? RETURNING task",
          )
          .get(actor, id, Date.now(), owner);
        if (!row) throw new Error("No pending approval");
        try {
          const status = await harness.signal(
            Number(row.task) as TaskId,
            decision,
            id,
            { allow },
            ctx,
          );
          const ok = status === "delivered" || status === "duplicate";
          db.prepare(
            "UPDATE approvals SET status=? WHERE id=? AND status='sending'",
          ).run(ok ? (allow ? "approved" : "denied") : "closed", id);
          db.audit("approval." + status, id);
          if (!ok) throw new Error("Closed");
        } finally {
          db.prepare(
            "UPDATE approvals SET status='pending' WHERE id=? AND status='sending'",
          ).run(id);
        }
      },
      async resetPrimary() {
        await primary.reset(undefined, ctx);
      },
      async abort(id?: number) {
        const chat =
          id === undefined
            ? primary
            : await harness.conversation(id as typeof primary.id, ctx);
        if (chat) await chat.abort(ctx);
      },
      async createConversation(
        instructions = "Respond to the person in this conversation.",
      ) {
        const chat = await harness.createConversation(
          {
            ownership: { kind: "ownerless" },
            agent: { model, instructions, tools: readers, maxTurns: 4 },
          },
          ctx,
        );
        configured.add(chat.id);
        return chat.id;
      },
      async ask(
        content: string,
        requestId: string,
        options: {
          image?: string;
          partial?: (text: string) => void;
          signal?: AbortSignal;
          conversationId?: number;
          admitted?: () => void;
        } = {},
      ) {
        if (!content.trim() || !requestId.trim())
          throw new Error("Empty prompt or request ID");
        const root =
          options.conversationId === undefined
            ? primary
            : await harness.conversation(
                options.conversationId as typeof primary.id,
                ctx,
              );
        if (!root) throw new Error("Unknown conversation");
        if (root.id !== owner && !configured.has(root.id)) {
          await root.configure({ model, tools: readers }, ctx);
          configured.add(root.id);
        }
        const submission = await root.submit(
          {
            type: "input",
            content: options.image
              ? [
                  { type: "text", text: content },
                  {
                    type: "image",
                    mimeType: "image/jpeg",
                    data: options.image,
                  },
                ]
              : content,
            requestId,
          },
          ctx,
        );
        if (root.id === owner)
          db.prepare(
            "INSERT OR IGNORE INTO messages(request,prompt,created) VALUES(?,?,?)",
          ).run(requestId, content, Date.now());
        options.admitted?.();
        const { partial, signal } = options;
        const watch = partial ? await root.watch(ctx) : undefined;

        const span = tracer.startSpan("tasuke.await");
        try {
          if (watch && partial && !signal?.aborted) {
            let last = "";
            function render(value: unknown) {
              const live = value as LiveState;
              if (!live.run?.inputs.includes(submission.id)) return;
              const text = live.generation?.message?.content
                .filter((p) => p.type === "text")
                .map((p) => p.text)
                .join("\n");
              if (text && text !== last) {
                last = text;
                partial?.(text);
              }
            }
            render(watch.value.docs["pi.live"]);
            watch.start(async (call) => {
              if (call.kind === "value") render(call.value.docs["pi.live"]);
            });
          }
          const result = await submission.wait(
            signal ? withAbortSignal(signal, ctx) : ctx,
          );
          if (result.status !== "done" || result.type !== "input") {
            if (
              "detail" in result &&
              String(result.detail).includes(unavailable)
            ) {
              if (root.id === owner)
                db.prepare("UPDATE messages SET answer=? WHERE request=?").run(
                  unavailable,
                  requestId,
                );
              throw Error(unavailable);
            }
            throw new Error("Submission ended with " + result.status);
          }
          const entry = await root.commit(
            (tx) => tx.entry(AssistantEntry, result.answer),
            ctx,
          );
          const message = entry?.model?.[0];
          if (message?.role !== "assistant")
            throw new Error("Missing assistant response");
          const answer = message.content
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join("\n");
          if (root.id === owner)
            db.prepare("UPDATE messages SET answer=? WHERE request=?").run(
              answer,
              requestId,
            );
          db.prepare("INSERT OR IGNORE INTO usage VALUES(?,?,?,?,?)").run(
            result.answer,
            message.model,
            message.usage.input,
            message.usage.output,
            message.usage.cost.total,
          );
          return answer;
        } finally {
          span.end();
          await watch?.stop();
        }
      },
      close: async () => {
        try {
          await harness.close(ctx);
        } finally {
          db.close();
        }
      },
    };
  } catch (error) {
    await harness.close(ctx);
    db.close();
    throw error;
  }
}
