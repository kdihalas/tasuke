import { workers } from "@tasuke/scheduler/index.ts";
import { join } from "node:path";
import { dataHome, localAssistant } from "@tasuke/runtime/local.ts";
import { server } from "./server.ts";
import { telegram, telegramConfig } from "@tasuke/telegram/telegram.ts";

const token = process.env.TASUKE_TOKEN;
if (!token) throw new Error("Set TASUKE_TOKEN before starting the daemon");
const config = telegramConfig(process.env);
const assistant = await localAssistant();
const app = server(assistant, token);
try {
  const gateway =
    config && telegram(join(dataHome(), "telegram.sqlite"), assistant, config);
  const controller = new AbortController();
  let polling: Promise<void> | undefined;
  let pool: ReturnType<typeof workers> | undefined;
  const stops: Array<() => Promise<unknown>> = [];
  try {
    if (process.env.TASUKE_DISCORD_TOKEN)
      stops.push(
        await (
          await import("@tasuke/discord/index.ts")
        ).discord(assistant, join(dataHome(), "discord.sqlite")),
      );
    if (process.env.TASUKE_SLACK_TOKEN)
      stops.push(
        await (await import("@tasuke/slack/index.ts")).slack(assistant),
      );
  } catch {
    await Promise.allSettled(stops.map((stop) => stop()));
    throw new Error("Messaging configuration failed");
  }
  app.addHook("preClose", async () => {
    controller.abort();
    await Promise.allSettled(stops.map((stop) => stop()));
    await pool?.close();
    await polling;
    gateway?.close();
  });
  const address = await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.TASUKE_PORT ?? 4381),
  });
  pool = workers(assistant.db, assistant);
  polling = gateway?.run(controller.signal);
  const shutdown = () => void app.close();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  console.log(address);
} catch (error) {
  await app.close();
  throw error;
}
