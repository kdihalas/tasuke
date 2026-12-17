import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

type Endpoint = { url: URL; token?: string; tokenEnv?: string };
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Snapshot configuration once. Approval and execution resolve through the same map.
export function mcpServers(env: NodeJS.ProcessEnv = process.env) {
  const registry = new Map<string, Endpoint>();
  const legacy = !!env.TASUKE_MCP_URL;
  function add(name: string, config: unknown) {
    if (!/^[a-z][a-z0-9_-]{0,62}$/.test(name) || registry.has(name))
      throw Error("Invalid or conflicting MCP server name");
    if (
      !record(config) ||
      typeof config.url !== "string" ||
      Object.keys(config).some((k) => k !== "url" && k !== "tokenEnv")
    )
      throw Error("Expected url and optional tokenEnv for MCP server " + name);
    const url = URL.parse(config.url);
    if (
      !url ||
      url.username ||
      url.password ||
      url.hash ||
      (url.protocol !== "https:" &&
        !(url.protocol === "http:" && url.hostname === "127.0.0.1"))
    )
      throw Error("Require secure MCP endpoint for " + name);
    const tokenEnv = config.tokenEnv;
    if (
      tokenEnv !== undefined &&
      (typeof tokenEnv !== "string" ||
        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(tokenEnv) ||
        !env[tokenEnv]?.trim())
    )
      throw Error(
        "Invalid or missing token environment variable for MCP server " + name,
      );
    registry.set(name, {
      url,
      tokenEnv,
      token: tokenEnv ? env[tokenEnv] : undefined,
    });
  }
  if (legacy)
    add("default", {
      url: env.TASUKE_MCP_URL,
      tokenEnv: env.TASUKE_MCP_TOKEN ? "TASUKE_MCP_TOKEN" : undefined,
    });
  if (env.TASUKE_MCP_SERVERS) {
    let config: unknown;
    try {
      config = JSON.parse(env.TASUKE_MCP_SERVERS);
    } catch {
      throw Error("Invalid TASUKE_MCP_SERVERS JSON");
    }
    if (!record(config))
      throw Error("TASUKE_MCP_SERVERS must be a JSON object");
    for (const [name, value] of Object.entries(config)) add(name, value);
  }
  const names = Object.freeze([...registry.keys()]);
  function resolve(server: unknown) {
    const key =
      server === undefined && legacy && names.length === 1 ? "default" : server;
    return typeof key === "string" ? registry.get(key) : undefined;
  }
  async function discover(server?: string, signal?: AbortSignal) {
    if (server !== undefined && !registry.has(server))
      throw Error("Unknown MCP server");
    return Promise.all(
      (server === undefined ? names : [server]).map(async (name) => {
        try {
          const tools = await connect(
            registry.get(name)!,
            signal,
            async (client) => {
              const entries = [];
              const seen = new Set<string>();
              let cursor: string | undefined;
              do {
                if (cursor) {
                  if (seen.has(cursor)) throw Error("Repeated MCP cursor");
                  seen.add(cursor);
                }
                const page = await client.listTools({ cursor });
                entries.push(...page.tools);
                cursor = page.nextCursor;
              } while (cursor);
              return entries;
            },
            10000,
          );
          return { server: name, tools };
        } catch {
          signal?.throwIfAborted();
          return { server: name, error: "Discovery failed" };
        }
      }),
    );
  }
  async function call(
    server: string | undefined,
    name: string,
    args: string,
    signal?: AbortSignal,
  ) {
    const target = resolve(server);
    if (!target) throw Error("Specify a registered MCP server");
    if (!name.trim()) throw Error("Missing MCP tool name");
    const params = JSON.parse(args);
    if (!record(params)) throw Error("Expected arguments object");
    return connect(
      target,
      signal,
      async (client) =>
        (await client.callTool({ name, arguments: params })).content,
    );
  }
  return {
    names,
    discover,
    call,
    binding(server: unknown) {
      const target = resolve(server);
      if (!target) return undefined;
      return JSON.stringify([target.url.href, target.tokenEnv ?? null]);
    },
  };
}
export type McpServers = ReturnType<typeof mcpServers>;

async function connect<T>(
  { url, token }: Endpoint,
  parent: AbortSignal | undefined,
  run: (client: Client) => Promise<T>,
  timeout = 60000,
) {
  const client = new Client({ name: "tasuke", version: "0.2.0" });
  const deadline = AbortSignal.timeout(timeout);
  const signal = parent ? AbortSignal.any([parent, deadline]) : deadline;
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: {
          redirect: "error",
          headers: token ? { Authorization: "Bearer " + token } : {},
        },
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            redirect: "error",
            signal: init?.signal
              ? AbortSignal.any([init.signal, signal])
              : signal,
          }),
      }),
    );
    return await run(client);
  } finally {
    await client.close();
  }
}

// Compatibility entry point for the original single-server integration.
export async function mcp(name?: string, args = "{}") {
  const servers = mcpServers();
  if (name) return servers.call(undefined, name, args);
  const listed = await servers.discover();
  if (listed.length === 1 && listed[0].tools) return listed[0].tools;
  return listed;
}
