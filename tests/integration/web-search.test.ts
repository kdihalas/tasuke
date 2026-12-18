import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxProvider, fauxAssistantMessage as reply, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { pending } from "../../packages/gateway/control.ts";
import { openAssistant } from "../assistant.ts";

test("only the primary conversation can search SearXNG, without an approval", { timeout: 10_000 }, async (t) => {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.url ?? "");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ results: [
      { title: "Example", url: "https://example.org/page", content: "Example snippet" },
      { title: "Unsafe link", url: "javascript:alert(1)" },
    ] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const prior = process.env.TASUKE_SEARXNG_URL;
  process.env.TASUKE_SEARXNG_URL = `http://127.0.0.1:${address.port}/search`;
  t.after(() => {
    if (prior === undefined) delete process.env.TASUKE_SEARXNG_URL;
    else process.env.TASUKE_SEARXNG_URL = prior;
  });
  const dir = mkdtempSync(join(tmpdir(), "tasuke-web-search-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
  const assistant = await openAssistant(join(dir, "journal"), fake.provider, { provider: "test", modelId: "test" });
  t.after(async () => { await assistant.close(); rmSync(dir, { recursive: true, force: true }); });
  const query = "C++ & format=html";
  const isolated = await assistant.createConversation();
  for (const conversationId of [isolated, undefined]) {
    let received = "";
    fake.setResponses([
      reply([fauxToolCall("web_search", { query })], { stopReason: "toolUse" }),
      (ctx) => { received = JSON.stringify(ctx); return reply("Done"); },
    ]);
    assert.equal(await assistant.ask("Search the web", String(conversationId), { conversationId }), "Done");
    assert.equal(pending(assistant).length, 0);
    if (conversationId === undefined) {
      assert.match(received, /https:\/\/example.org\/page/);
      assert.doesNotMatch(received, /Unsafe link/);
    } else {
      assert.equal(requests.length, 0);
    }
  }
  assert.equal(requests.length, 1);
  const url = new URL(requests[0], "http://127.0.0.1");
  assert.equal(url.pathname, "/search");
  assert.deepEqual([...url.searchParams], [["q", query], ["format", "json"]]);
});
