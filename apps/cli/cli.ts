import { loadConfig } from "@tasuke/config/file.ts";
import { promptApprovals } from "./approvals.ts";
import { randomUUID } from "node:crypto";
import { localAssistant } from "@tasuke/runtime/local.ts";
import { remoteAsk } from "@tasuke/gateway/remote.ts";
async function main() {
  const input = process.argv.slice(2).join(" ").trim();
  if (!input || input === "--help") {
    console.log('Usage: pnpm start "Your question"');
    return;
  }
  loadConfig(process.env, true);
  const requestId = process.env.TASUKE_REQUEST_ID || randomUUID();
  console.error("Request ID:", requestId);
  if (process.env.TASUKE_URL) {
    await remoteAsk(
      process.env.TASUKE_URL,
      process.env.TASUKE_TOKEN,
      input,
      requestId,
      (text) => process.stdout.write(text),
    );
    console.log();
    return;
  }
  const assistant = await localAssistant();
  const controller = new AbortController();
  const monitor = promptApprovals(assistant, controller.signal);
  try {
    console.log(await Promise.race([assistant.ask(input, requestId), monitor]));
  } finally {
    controller.abort();
    try {
      await monitor;
    } finally {
      await assistant.close();
    }
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Tasuke failed");
  process.exitCode = 1;
});
