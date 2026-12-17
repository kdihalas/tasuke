import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { openAssistant } from "./runtime.ts";

import { DatabaseSync } from "node:sqlite";
export const dataHome = () =>
  process.env.TASUKE_HOME || join(homedir(), ".tasuke");
export async function localAssistant() {
  if (!process.env.OPENAI_API_KEY) throw new Error("Set OPENAI_API_KEY first");
  if (!process.env.TYPESAFE_API_KEY?.trim())
    throw Error("Set TYPESAFE_API_KEY for mandatory Jev routing");
  const home = dataHome();
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(join(home, "owner.sqlite"));
  try {
    lock.exec("BEGIN EXCLUSIVE");
  } catch {
    lock.close();
    throw new Error(
      "Cannot acquire Tasuke storage lock. If the daemon is running, set TASUKE_URL.",
    );
  }
  try {
    const assistant = await openAssistant(
      join(home, "session.sqlite"),
      openaiProvider(),
      {
        provider: "openai",
        modelId: process.env.TASUKE_MODEL || "gpt-5-mini",
      },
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
