import { readFileSync, existsSync } from "node:fs";
import { action, snapshot } from "@tasuke/gateway/control.ts";
import Fastify from "fastify";
import { timingSafeEqual } from "node:crypto";
import type { openAssistant } from "../../packages/runtime/runtime.ts";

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
  const assets = new Map([
    ["/", "index.html"],
    ["/app.js", "app.js"],
    ["/app.css", "app.css"],
  ]);
  for (const [url, file] of assets) {
    const path = new URL("../web/dist/" + file, import.meta.url);
    if (existsSync(path)) {
      const bytes = readFileSync(path);
      app.get(url, async (_, reply) =>
        reply
          .type(
            file.endsWith("js")
              ? "text/javascript"
              : file.endsWith("css")
                ? "text/css"
                : "text/html",
          )
          .send(bytes),
      );
    }
  }
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      );
    if (req.method === "GET" && assets.has(req.url)) return;
    const auth = Buffer.from(req.headers.authorization ?? "");
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
      return reply.code(401).send({ error: "Unauthorized" });
  });
  app.get<{ Params: { name: string; version: string } }>(
    "/v1/skills/:name/:version",
    async (req, reply) => {
      const row = assistant.db
        .prepare("SELECT body FROM skills WHERE name=? AND version=?")
        .get(req.params.name, Number(req.params.version));
      return row ?? reply.code(404).send({ error: "Skill not found" });
    },
  );
  app.get<{ Querystring: { q?: string } }>("/v1/state", async (req) =>
    snapshot(assistant, String(req.query.q ?? "").slice(0, 256)),
  );
  app.post<{ Body: Record<string, unknown> }>(
    "/v1/control",
    async (req, reply) => {
      try {
        return { result: await action(assistant, req.body) };
      } catch {
        return reply.code(400).send({ error: "Invalid or expired action" });
      }
    },
  );
  const identitySchema = {
    type: "object",
    required: ["file"],
    properties: { file: { enum: ["SOUL.md", "USER.md"] } },
  };
  type Params = { file: "SOUL.md" | "USER.md" };
  app.get<{ Params: Params }>(
    "/v1/identity/:file",
    { schema: { params: identitySchema } },
    async (req, reply) => {
      try {
        return assistant.identity.read(req.params.file);
      } catch {
        return reply.code(400).send({ error: "Cannot read identity file" });
      }
    },
  );
  app.post<{ Params: Params; Body: { text: string; revision: string } }>(
    "/v1/identity/:file",
    { schema: { params: identitySchema } },
    async (req, reply) => {
      try {
        const updated = assistant.identity.save(
          req.params.file,
          req.body.text,
          req.body.revision,
        );
        if (!updated)
          return reply.code(409).send({ error: "File changed on disk" });
        return updated;
      } catch {
        return reply.code(400).send({ error: "Cannot save identity file" });
      }
    },
  );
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
      } catch (error) {
        send(
          "error",
          error instanceof Error && error.message === assistant.routingError
            ? assistant.routingError
            : "Assistant request failed",
        );
      } finally {
        clearInterval(timer);
        res.end();
      }
    },
  );
  return app;
}
