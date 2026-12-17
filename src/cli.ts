import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { openAssistant } from "./runtime.ts";

async function main() {
  const input = process.argv.slice(2).join(" ").trim();
  if (!input || input === "--help") {
    console.log('Usage: pnpm start "Your question"');
    return;
  }
  if (!process.env.OPENAI_API_KEY) throw new Error("Set OPENAI_API_KEY first");
  const home = process.env.TASUKE_HOME || join(homedir(), ".tasuke");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const requestId = process.env.TASUKE_REQUEST_ID || randomUUID();
  console.error("Request ID:", requestId);
  const assistant = await openAssistant(
    join(home, "session.sqlite"),
    openaiProvider(),
    {
      provider: "openai",
      modelId: process.env.TASUKE_MODEL || "gpt-5-mini",
    },
  );
  try {
    console.log(await assistant.ask(input, requestId));
  } finally {
    await assistant.close();
  }
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Tasuke failed");
  process.exitCode = 1;
});
