import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
export async function mcp(name?: string, args?: string) {
  const url = new URL(process.env.TASUKE_MCP_URL!);
  if (
    url.protocol !== "https:" &&
    !(url.protocol === "http:" && url.hostname === "127.0.0.1")
  )
    throw new Error("Require secure MCP endpoint");
  const token = process.env.TASUKE_MCP_TOKEN;
  const client = new Client({ name: "tasuke", version: "0.2.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: {
          redirect: "error",
          headers: token ? { Authorization: "Bearer " + token } : {},
        },
      }),
    );
    if (!name) return (await client.listTools()).tools;
    const params = JSON.parse(args || "{}");
    if (!params || typeof params !== "object" || Array.isArray(params))
      throw new Error("Expected arguments object");
    return (await client.callTool({ name, arguments: params })).content;
  } finally {
    await client.close();
  }
}
