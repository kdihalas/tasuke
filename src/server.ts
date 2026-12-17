import Fastify from "fastify";
import { timingSafeEqual } from "node:crypto";
import type { openAssistant } from "./runtime.ts";

export function server(
  assistant: Awaited<ReturnType<typeof openAssistant>>,
  token: string,
) {
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(token))
    throw new Error(
      "Set TASUKE_TOKEN to a random 32-128 character base64url token",
    );
  const expected = Buffer.from("Bearer " + token);
  const app = Fastify({ bodyLimit: 65536, forceCloseConnections: true });
  app.addHook("onClose", async () => assistant.close());
  app.addHook("onRequest", async (req, reply) => {
    const auth = Buffer.from(req.headers.authorization ?? "");
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
      return reply.code(401).send({ error: "Unauthorized" });
  });
  app.get("/health", async () => ({ status: "ok" }));
  app.post<{ Body: { content: string; requestId: string } }>(
    "/v1/ask",
    {
      schema: {
        body: {
          type: "object",
          required: ["content", "requestId"],
          properties: {
            content: { type: "string", pattern: "\\S" },
            requestId: { type: "string", pattern: "^[a-zA-Z0-9_-]{1,128}$" },
          },
        },
      },
    },
    async (req, reply) => {
      const { content, requestId } = req.body;
      reply.hijack();
      const res = reply.raw;
      const controller = new AbortController();
      res.once("close", () => controller.abort());
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      });
      function send(event: string, text: string) {
        if (res.destroyed || (event === "partial" && res.writableNeedDrain))
          return;
        res.write(
          "event: " + event + "\ndata: " + JSON.stringify(text) + "\n\n",
        );
      }

      const timer = setInterval(() => {
        if (!res.writableNeedDrain && !res.destroyed) res.write(": ping\n\n");
      }, 15000);
      res.once("close", () => clearInterval(timer));
      try {
        const answer = await assistant.ask(content, requestId, {
          partial: (text) => send("partial", text),
          signal: controller.signal,
          admitted: () => send("request", requestId),
        });
        send("done", answer);
      } catch {
        send("error", "Assistant request failed");
      } finally {
        clearInterval(timer);
        res.end();
      }
    },
  );
  return app;
}
