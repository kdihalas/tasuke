import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/chord/context";
import { createModels, type Provider } from "@earendil-works/pi-ai/models";
import {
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
    const root = await harness.root(ctx, { agent: { model } });
    harness.resume();
    return {
      async ask(content: string, requestId: string) {
        if (!content.trim() || !requestId.trim())
          throw new Error("Empty prompt or request ID");
        const submission = await root.submit(
          { type: "input", content, requestId },
          ctx,
        );
        const result = await submission.wait(ctx);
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
      },
      close: () => harness.close(ctx),
    };
  } catch (error) {
    await harness.close(ctx);
    throw error;
  }
}
