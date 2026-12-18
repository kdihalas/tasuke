import { appendFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

appendFileSync(process.argv[2], "started\n");
const server = new McpServer({ name: "stdio-fixture", version: "1" });
server.registerTool("hello", { description: "Test a local subprocess" }, async () => ({
  content: [{ type: "text", text: `allowed=${process.env.STDIO_FIXTURE_VALUE}; token-inherited=${"TASUKE_TOKEN" in process.env}` }],
}));
await server.connect(new StdioServerTransport());
