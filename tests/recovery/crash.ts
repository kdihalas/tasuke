import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
fake.setResponses([() => process.exit(42)]);
const assistant = await openAssistant(process.argv[2], fake.provider, {
  provider: "test",
  modelId: "local",
});
await assistant.ask("recover me", "crash");
