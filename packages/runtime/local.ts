import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { openaiCodexProvider } from "@earendil-works/pi-ai/providers/openai-codex";
import { openAssistant } from "./runtime.ts";
import { codexCredentials, readCodexCredential } from "./codex.ts";

export const dataHome = () =>
  process.env.TASUKE_HOME || join(homedir(), ".tasuke");

export function chatModel() {
  const mode = process.env.TASUKE_PROVIDER ?? "openai";
  if (mode !== "openai" && mode !== "openai-codex")
    throw Error("Set TASUKE_PROVIDER to openai or openai-codex");
  const codex = mode === "openai-codex";
  if (codex && !readCodexCredential(dataHome()))
    throw Error("Sign in to ChatGPT with pnpm config:login");
  if (!codex && !process.env.OPENAI_API_KEY?.trim())
    throw Error("Missing openai.apiKey or OPENAI_API_KEY");
  const provider = codex ? openaiCodexProvider() : openaiProvider();
  const modelId = process.env.TASUKE_MODEL || (codex ? "gpt-6-luna" : "gpt-5-mini");
  if (codex && !provider.getModels().some((model) => model.id === modelId))
    throw Error("Unknown Codex model. Set openai.model to a Codex model or omit it.");
  return { provider, model: { provider: mode, modelId }, codex };
}

export function lockHome(home: string) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(join(home, "owner.sqlite"));
  try {
    lock.exec("BEGIN EXCLUSIVE");
  } catch {
    lock.close();
    throw new Error(
      "Cannot acquire Tasuke storage lock. If the daemon is running, set TASUKE_URL or stop the daemon before signing in.",
    );
  }
  return lock;
}

export async function localAssistant() {
  if (!process.env.TYPESAFE_API_KEY?.trim())
    throw Error("Set TYPESAFE_API_KEY for mandatory Jev routing");
  const home = dataHome();
  const lock = lockHome(home);
  try {
    const { provider, model, codex } = chatModel();
    const assistant = await openAssistant(
      join(home, "session.sqlite"),
      provider,
      model,
      undefined,
      codex ? await codexCredentials(home) : undefined,
    );
    return {
      ...assistant,
      async close() {
        try {
          await assistant.close();
        } finally {
          lock.close();
        }
      },
    };
  } catch (error) {
    lock.close();
    throw error;
  }
}
