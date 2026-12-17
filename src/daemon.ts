import { join } from "node:path";
import { dataHome, localAssistant } from "./local.ts";
import { server } from "./server.ts";
import { telegram, telegramConfig } from "./telegram.ts";

const token = process.env.TASUKE_TOKEN;
if (!token) throw new Error("Set TASUKE_TOKEN before starting the daemon");
const config = telegramConfig(process.env);
const assistant = await localAssistant();
try {
  const app = server(assistant, token);
  const gateway =
    config && telegram(join(dataHome(), "telegram.sqlite"), assistant, config);
  const controller = new AbortController();
  let polling: Promise<void> | undefined;
  app.addHook("preClose", async () => {
    controller.abort();
    await polling;
    gateway?.close();
  });
  const address = await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.TASUKE_PORT ?? 4381),
  });
  polling = gateway?.run(controller.signal);
  const shutdown = () => void app.close();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  console.log(address);
} catch (error) {
  await assistant.close();
  throw error;
}
