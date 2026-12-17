import {
  AssistantEntry,
  configure,
  defineTool,
  SubmissionSettled,
  type ToolRegistration,
} from "@earendil-works/pi-durable";
import { obj, str } from "@earendil-works/pi-schema";
import { profile, profiles } from "@tasuke/agents/index.ts";
import { field } from "@tasuke/config/index.ts";

export function consultation(readers: ToolRegistration[]) {
  return defineTool({
    name: "consult",
    description:
      "Get an independent specialist answer in this turn. Use for a meaningful second opinion, not routine requests. Select " +
      Object.keys(profiles).join(", ") +
      ". Supply evidence, question and acceptance criteria. The child sees only this brief and built-in skills.",
    parameters: obj({ profile: str(), brief: str() }),
    replay: "safe",
    async execute(args, api, context) {
      const role = profile(args.profile);
      const brief = field(args.brief, 12000);
      const answered = await api.readSignal(
        SubmissionSettled,
        "answered",
        context,
      );
      if (answered) {
        if (
          answered.kind === "value" &&
          answered.value.status === "done" &&
          answered.value.type === "input"
        ) {
          const id = answered.value.answer;
          const entry = await api.commit(
            (tx) => tx.entry(AssistantEntry, id),
            context,
          );
          const message = entry?.model?.[0];
          if (message?.role === "assistant") {
            const answer = message.content
              .filter((p) => p.type === "text")
              .map((p) => p.text)
              .join("\n");
            if (answer.trim())
              return {
                output: [
                  {
                    type: "text" as const,
                    text: JSON.stringify({
                      role,
                      answer: answer.slice(0, 16000),
                      truncated: answer.length > 16000,
                    }),
                  },
                ],
              };
          }
        }
        return {
          isError: true,
          output: [
            {
              type: "text" as const,
              text: "Specialist returned no usable answer. Continue from available evidence.",
            },
          ],
        };
      }
      const child = await api.commit(async (tx) => {
        const existing = (
          await tx.scanConversations({ ownerTaskId: api.taskId }, 1)
        ).items[0];
        if (existing) return existing.id;
        const created = await tx.createConversation({
          ownership: { kind: "task", taskId: api.taskId },
        });
        await configure(tx, created.id, {
          tools: readers,
          instructions: profiles[role],
          maxTurns: 4,
        });
        return created.id;
      }, context);
      const handle = await api.conversation(child, context);
      if (!handle) throw Error("Missing specialist conversation");
      await handle.submit(
        {
          type: "input",
          content: brief,
          requestId: "consult-" + api.taskId,
          notify: { taskId: api.taskId, key: "answered" },
        },
        context,
      );
      return {
        kind: "sleep" as const,
        signals: [SubmissionSettled.key("answered")],
        checkpoint: { child },
      };
    },
  });
}
