import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
  fauxToolCall,
} from "@earendil-works/pi-ai/providers/faux";
import { mcp, mcpServers } from "../../packages/mcp/index.ts";
import { openAssistant } from "../assistant.ts";
import { pending, snapshot } from "../../packages/gateway/control.ts";

async function endpoint(t: TestContext, label: string) {
  const headers: (string | undefined)[] = [];
  let calls = 0;
  const server = createServer(async (req, res) => {
    headers.push(req.headers.authorization);
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    const connection = new McpServer({ name: label, version: "1" });
    connection.registerTool("hello", { description: "greet" }, async () => {
      calls++;
      return { content: [{ type: "text", text: label }] };
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => void connection.close());
    await connection.connect(transport);
    await transport.handleRequest(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  return {
    url: "http://127.0.0.1:" + address.port,
    headers,
    get calls() {
      return calls;
    },
  };
}
function environment(t: TestContext, env: NodeJS.ProcessEnv) {
  const old = process.env;
  process.env = {
    ...old,
    TASUKE_MCP_SERVERS: "",
    TASUKE_MCP_URL: "",
    TASUKE_MCP_TOKEN: "",
    ...env,
  };
  t.after(() => {
    process.env = old;
  });
}
test("legacy MCP discovery and execution still use the default endpoint", async (t) => {
  const node = await endpoint(t, "hello");
  environment(t, { TASUKE_MCP_URL: node.url });
  assert.match(JSON.stringify(await mcp()), /hello/);
  assert.deepEqual(await mcp("hello", "{}"), [{ type: "text", text: "hello" }]);
  assert.deepEqual(mcpServers().names, ["default"]);
});
test("MCP configuration rejects invalid endpoints, aliases and credentials", () => {
  for (const value of [
    "broken",
    "[]",
    '{"bad name":{"url":"https://example.org"}}',
    '{"one":{"url":"http://example.org"}}',
    '{"one":{"url":"https://user:pass@example.org"}}',
    '{"one":{"url":"https://example.org","token":"oops"}}',
    '{"one":{"url":"https://example.org","tokenEnv":"MISSING"}}',
    '{"default":{"url":"https://example.org"}}',
  ]) {
    assert.throws(
      () =>
        mcpServers({
          TASUKE_MCP_SERVERS: value,
          TASUKE_MCP_URL: "https://default.example.org",
        }),
      /MCP/,
    );
  }
});
test("MCP discovery isolates a failed server and rejects ambiguous or unknown calls", async (t) => {
  const node = await endpoint(t, "one");
  const servers = mcpServers({
    TASUKE_MCP_URL: node.url,
    TASUKE_MCP_SERVERS: JSON.stringify({ down: { url: "http://127.0.0.1:1" } }),
  });
  const result = await servers.discover();
  assert.equal(result[0].tools?.[0].name, "hello");
  assert.equal(result[1].error, "Discovery failed");
  assert.equal((await servers.discover("default")).length, 1);
  await assert.rejects(servers.call(undefined, "hello", "{}"), /server/);
  await assert.rejects(servers.call("unknown", "hello", "{}"), /server/);
  await assert.rejects(servers.call("default", "hello", "[]"), /object/);
  assert.equal(node.calls, 0);
});
test(
  "same-named tools use the approved endpoint and separate tokens",
  { timeout: 15000 },
  async (t) => {
    const alpha = await endpoint(t, "one"),
      beta = await endpoint(t, "two");
    const settings = {
      ALPHA_KEY: "alpha-credential",
      BETA_KEY: "beta-credential",
      TASUKE_MCP_SERVERS: JSON.stringify({
        alpha: { url: alpha.url, tokenEnv: "ALPHA_KEY" },
        beta: { url: beta.url, tokenEnv: "BETA_KEY" },
      }),
    };
    environment(t, settings);
    const dir = mkdtempSync(join(tmpdir(), "tasuke-mcp-"));
    const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
    const a = await openAssistant(join(dir, "journal"), fake.provider, {
      provider: "test",
      modelId: "test",
    });
    t.after(async () => {
      await a.close();
      rmSync(dir, { recursive: true, force: true });
    });
    const seen: string[] = [];
    fake.setResponses([
      reply([fauxToolCall("list_mcp", {})], { stopReason: "toolUse" }),
      (ctx) => {
        seen.push(JSON.stringify(ctx));
        return reply(
          [
            fauxToolCall("call_mcp", {
              server: "beta",
              name: "hello",
              args: "{}",
            }),
          ],
          { stopReason: "toolUse" },
        );
      },
      (ctx) => {
        seen.push(JSON.stringify(ctx));
        return reply("done");
      },
    ]);
    const work = a.ask("Call hello on beta", "mcp");
    for (let i = 0; i < 200 && !pending(a).length; i++) await pause(20);
    const ticket = pending(a)[0];
    assert.equal(ticket?.tool, "call_mcp");
    assert.equal(JSON.parse(String(ticket.args)).server, "beta");
    assert.equal(alpha.calls + beta.calls, 0);
    const state = await snapshot(a);
    assert.deepEqual(state.mcpServers, [{ name: "alpha" }, { name: "beta" }]);
    assert.doesNotMatch(
      JSON.stringify(state),
      /alpha-credential|beta-credential|127\.0\.0\.1:/,
    );
    process.env.TASUKE_MCP_SERVERS = JSON.stringify({
      beta: { url: alpha.url },
    });
    await a.decide(String(ticket.id), true, "operator");
    assert.equal(await work, "done");
    assert.equal(alpha.calls, 0);
    assert.equal(beta.calls, 1);
    assert.ok(
      alpha.headers.length &&
        alpha.headers.every((v) => v === "Bearer alpha-credential"),
    );
    assert.ok(
      beta.headers.length &&
        beta.headers.every((v) => v === "Bearer beta-credential"),
    );
    assert.match(seen[0], /alpha/);
    assert.match(seen[0], /beta/);
    assert.match(seen[1], /two/);
    assert.doesNotMatch(seen.join(""), /alpha-credential|beta-credential/);
  },
);

test(
  "changing an alias destination across recovery requires a fresh approval",
  { timeout: 20000 },
  async (t) => {
    const first = await endpoint(t, "old"),
      second = await endpoint(t, "new");
    const config = (url: string) => JSON.stringify({ issues: { url } });
    environment(t, { TASUKE_MCP_SERVERS: config(first.url) });
    const dir = mkdtempSync(join(tmpdir(), "mcp-resume-"));
    const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
    const open = () =>
      openAssistant(join(dir, "db"), fake.provider, {
        provider: "test",
        modelId: "test",
      });
    let a = await open();
    t.after(async () => {
      await a.close();
      rmSync(dir, { recursive: true, force: true });
    });
    fake.setResponses([
      reply(
        [
          fauxToolCall("call_mcp", {
            server: "issues",
            name: "hello",
            args: "{}",
          }),
        ],
        { stopReason: "toolUse" },
      ),
      reply("done"),
    ]);
    async function ticket() {
      for (let i = 0; i < 200; i++) {
        const row = pending(a)[0];
        if (row) return String(row.id);
        await pause(20);
      }
      throw Error("No pending ticket");
    }
    const stop = new AbortController();
    const previous = a
      .ask("Call hello", "same", { signal: stop.signal })
      .catch(() => null);
    const original = await ticket();
    stop.abort();
    await previous;
    await a.close();
    process.env.TASUKE_MCP_SERVERS = config(second.url);
    a = await open();
    await a.decide(original, true, "test");
    const replacement = await ticket();
    assert.notEqual(replacement, original);
    assert.equal(first.calls + second.calls, 0);
    await a.decide(replacement, true, "test");
    assert.equal(await a.ask("Call hello", "same"), "done");
    assert.equal(first.calls, 0);
    assert.equal(second.calls, 1);
  },
);
