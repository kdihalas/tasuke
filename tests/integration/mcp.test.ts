import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { mcp } from "../../packages/mcp/index.ts";
test("MCP discovery and execution use a local Streamable HTTP server", async (t) => {
  const server = createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    const connection = new McpServer({ name: "test", version: "1" });
    connection.registerTool("hello", { description: "greet" }, async () => ({
      content: [{ type: "text", text: "hello" }],
    }));
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    await connection.connect(transport);
    await transport.handleRequest(req, res);
    res.on("close", () => void connection.close());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  process.env.TASUKE_MCP_URL = "http://127.0.0.1:" + address.port;
  delete process.env.TASUKE_MCP_TOKEN;
  assert.match(JSON.stringify(await mcp()), /hello/);
  assert.deepEqual(await mcp("hello", "{}"), [{ type: "text", text: "hello" }]);
});
