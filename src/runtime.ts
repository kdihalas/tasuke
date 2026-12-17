import {
  BACKGROUND_CONTEXT as ctx,
  withAbortSignal,
} from "@earendil-works/chord/context";
import { createModels, type Provider } from "@earendil-works/pi-ai/models";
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
) {
  const models = createModels();
  models.setProvider(provider);
  const storage = await openNodeSqliteStorage(path);
  const harness = await Harness.open(
    storage,
    { models, registry: createRegistry() },
    ctx,
  );
  try {
    const primary = await harness.root(ctx, { agent: { model } });
    harness.resume();
    return {
      async createConversation() {
        const chat = await harness.createConversation(
          { ownership: { kind: "ownerless" }, agent: { model } },
          ctx,
        );
        return chat.id;
      },
      async ask(
        content: string,
        requestId: string,
        options: {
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
        const submission = await root.submit(
          { type: "input", content, requestId },
          ctx,
        );
        options.admitted?.();
        const { partial, signal } = options;
        const watch = partial ? await root.watch(ctx) : undefined;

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
            throw new Error("Submission ended with " + result.status);
          }
          const entry = await root.commit(
            (tx) => tx.entry(AssistantEntry, result.answer),
            ctx,
          );
          const message = entry?.model?.[0];
          if (message?.role !== "assistant")
            throw new Error("Missing assistant response");
          return message.content
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join("\n");
        } finally {
          await watch?.stop();
        }
      },
      close: () => harness.close(ctx),
    };
  } catch (error) {
    await harness.close(ctx);
    throw error;
  }
}
