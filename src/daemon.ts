import { localAssistant } from "./local.ts";
import { server } from "./server.ts";
const token = process.env.TASUKE_TOKEN;
if (!token) throw new Error("Set TASUKE_TOKEN before starting the daemon");
const assistant = await localAssistant();
try {
  const app = server(assistant, token);
  console.log(
    await app.listen({
      host: "127.0.0.1",
      port: Number(process.env.TASUKE_PORT ?? 4381),
    }),
  );
  const shutdown = () => void app.close();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
} catch (error) {
  await assistant.close();
  throw error;
}
