import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fauxProvider,
  fauxAssistantMessage,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../assistant.ts";
import { server } from "../../apps/server/server.ts";
import { remoteAsk } from "../../packages/gateway/remote.ts";
import { localAssistant } from "../../packages/runtime/local.ts";

test(
  "two clients, disconnect, streaming and daemon restart use one model call",
  { timeout: 45000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "tasuke-http-"));
    const fake = fauxProvider({
      provider: "test",
      models: [{ id: "local" }],
      tokensPerSecond: 30,
      tokenSize: { min: 1, max: 1 },
    });
    const answer = "助け hello\n" + "stream ".repeat(8);
    fake.setResponses([fauxAssistantMessage(answer)]);
    const token = "a".repeat(48);
    const start = async () => {
      const app = server(
        await openAssistant(join(dir, "test.sqlite"), fake.provider, {
          provider: "test",
          modelId: "local",
        }),
        token,
      );
      const url = await app.listen({ host: "127.0.0.1", port: 0 });
      return { app, url };
    };
    let { app, url } = await start();
    t.after(async () => {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    });
    const headers = {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    };
    assert.equal((await fetch(url + "/health")).status, 401);
    assert.equal((await fetch(url + "/health", { headers })).status, 200);
    assert.equal(
      (await fetch(url + "/v1/ask", { method: "POST", headers, body: "{}" }))
        .status,
      400,
    );
    await assert.rejects(
      remoteAsk("http://example.org", token, "question", "1", () => {}),
      /HTTPS/,
    );
    await assert.rejects(
      remoteAsk(url, "b".repeat(48), "question", "1", () => {}),
      /401/,
    );
    const first = await fetch(url + "/v1/ask", {
      method: "POST",
      headers,
      body: JSON.stringify({ requestId: "1", content: "question" }),
    });
    const reader = first.body!.getReader();
    assert.match(
      new TextDecoder().decode((await reader.read()).value),
      /event: request/,
    );
    const chunks: string[] = [];
    const second = remoteAsk(url, token, "question", "1", (s) =>
      chunks.push(s),
    );
    await reader.cancel();
    await second;
    assert.equal(chunks.join(""), answer);
    assert.ok(chunks.length > 1, "expected intermediate output");
    await app.close();
    ({ app, url } = await start());
    let replay = "";
    await remoteAsk(url, token, "question", "1", (s) => (replay += s));
    assert.equal(replay, answer);
    const cli = await promisify(execFile)(
      process.execPath,
      ["apps/cli/cli.ts", "question"],
      {
        env: { TASUKE_URL: url, TASUKE_TOKEN: token, TASUKE_REQUEST_ID: "1" },
        timeout: 20000,
      },
    );
    assert.equal(cli.stdout, answer + "\n");
    const file = join(dir, "client.json");
    writeFileSync(file, JSON.stringify({ server: { token }, cli: { url } }), {
      mode: 0o600,
    });
    const fromFile = await promisify(execFile)(
      process.execPath,
      ["apps/cli/cli.ts", "question"],
      { env: { TASUKE_CONFIG: file, TASUKE_REQUEST_ID: "1" }, timeout: 20000 },
    );
    assert.equal(fromFile.stdout, cli.stdout);
    assert.match(cli.stderr, /Request ID: 1/);
    assert.equal(fake.state.callCount, 1);
  },
);

test("one owner per data directory", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-lock-"));
  const old = process.env;
  process.env = {
    ...old,
    TASUKE_HOME: dir,
    OPENAI_API_KEY: "offline",
  };
  t.after(() => {
    process.env = old;
    rmSync(dir, { recursive: true, force: true });
  });
  delete process.env.TYPESAFE_API_KEY;
  await assert.rejects(localAssistant(), /TYPESAFE_API_KEY/);
  process.env.TYPESAFE_API_KEY = "offline";
  const first = await localAssistant();
  try {
    await assert.rejects(localAssistant(), /storage lock/);
  } finally {
    await first.close();
  }
  await (await localAssistant()).close();
});
