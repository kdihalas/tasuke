import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";

const text = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\0\r\n]+$/);
const envName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);
const secret = z.union([text, z.strictObject({ env: envName })]);
const id = z.string().regex(/^[1-9]\d{0,19}$/);
const chat = z.strictObject({
  token: secret,
  users: z.array(id).min(1),
  operator: id.optional(),
});
const kit = z.string().regex(/^[a-zA-Z0-9][\w./:@-]*$/);
const readOnly = z.array(z.strictObject({
  name: text,
  args: z.record(z.string(), z.unknown()),
  description: text.max(240),
})).optional();
const httpEndpoint = z
  .strictObject({
    url: text,
    token: secret.optional(),
    tokenEnv: envName.optional(),
    readOnly,
  })
  .refine((v) => !(v.token && v.tokenEnv));
const stdioEndpoint = z.strictObject({
  command: text,
  args: z.array(z.string().regex(/^[^\0]*$/)).optional(),
  passEnv: z.array(envName).optional(),
  readOnly,
});
const schema = z.strictObject({
  dataDir: text.optional(),
  server: z
    .strictObject({
      port: z.int().min(1).max(65535).optional(),
      token: secret.optional(),
    })
    .optional(),
  cli: z
    .strictObject({
      url: text.refine((value) => {
        const url = URL.parse(value);
        return (
          !!url &&
          !url.username &&
          !url.password &&
          (url.protocol === "https:" ||
            (url.protocol === "http:" &&
              ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))
        );
      }),
    })
    .optional(),
  openai: z
    .strictObject({
      provider: z.enum(["openai", "openai-codex"]).optional(),
      apiKey: secret.optional(),
      model: text.optional(),
    })
    .optional(),
  jev: z.strictObject({ apiKey: secret }).optional(),
  channels: z
    .strictObject({
      telegram: chat.optional(),
      discord: chat.optional(),
      slack: z
        .strictObject({
          token: secret,
          appToken: secret,
          team: text,
          users: z.array(z.string().regex(/^[A-Za-z0-9]+$/)).min(1),
        })
        .optional(),
    })
    .optional(),
  mcp: z
    .strictObject({
      servers: z.record(z.string().regex(/^[a-z][a-z0-9_-]{0,62}$/), z.union([httpEndpoint, stdioEndpoint])),
    })
    .optional(),
  searxng: z.strictObject({ url: text }).optional(),
  sandbox: z
    .strictObject({
      enabled: z.boolean(),
      general: kit.optional(),
      developer: kit.optional(),
      browser: kit.optional(),
    })
    .optional(),
});

export function configPath(env: NodeJS.ProcessEnv = process.env) {
  return resolve(
    env.TASUKE_CONFIG ||
      join(env.TASUKE_HOME || join(homedir(), ".tasuke"), "config.json"),
  );
}
export function initConfig(env: NodeJS.ProcessEnv = process.env) {
  const file = configPath(env);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const initial = {
    server: { port: 4381, token: randomBytes(32).toString("hex") },
    openai: { apiKey: { env: "OPENAI_API_KEY" }, model: "gpt-5-mini" },
    jev: { apiKey: { env: "TYPESAFE_API_KEY" } },
    channels: {},
    mcp: { servers: {} },
    sandbox: { enabled: false },
  };
  writeFileSync(file, JSON.stringify(initial, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  return file;
}

// Translate once at the process boundary so existing SDK and adapter settings
// remain compatible. Never interpret arbitrary JSON keys as process variables.
export function loadConfig(env: NodeJS.ProcessEnv = process.env, cli: boolean | "login" = false) {
  const file = configPath(env);
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch (e) {
    if (!env.TASUKE_CONFIG && (e as NodeJS.ErrnoException).code === "ENOENT")
      return;
    throw Error("Cannot read Tasuke configuration at " + file);
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error("Invalid JSON in " + file);
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw Error(
      "Invalid Tasuke configuration at " +
        (parsed.error.issues[0].path.join(".") || "root") +
        " in " +
        file,
    );
  const cfg = parsed.data;
  const updates: Record<string, string> = {};
  function set(key: string, value: string | undefined) {
    if (value !== undefined && env[key] === undefined) updates[key] = value;
  }
  function credential(key: string, value: z.infer<typeof secret> | undefined) {
    if (env[key] !== undefined || value === undefined) return;
    if (typeof value === "string") return set(key, value);
    const ref = env[value.env];
    if (!ref?.trim())
      throw Error("Missing secret reference for " + key + " in " + file);
    set(key, ref);
  }
  if (cfg.dataDir) set("TASUKE_HOME", resolve(dirname(file), cfg.dataDir));
  if (cli === "login") {
    Object.assign(env, updates);
    return file;
  }
  set("TASUKE_PORT", cfg.server?.port?.toString());
  set("TASUKE_URL", cfg.cli?.url);
  const remote = cli && !!(env.TASUKE_URL ?? updates.TASUKE_URL);
  if (!cli || remote) credential("TASUKE_TOKEN", cfg.server?.token);
  if (remote) {
    Object.assign(env, updates);
    return file;
  }
  set("TASUKE_PROVIDER", cfg.openai?.provider);
  set("TASUKE_MODEL", cfg.openai?.model);
  set("TASUKE_SEARXNG_URL", cfg.searxng?.url);
  if ((env.TASUKE_PROVIDER ?? updates.TASUKE_PROVIDER) !== "openai-codex")
    credential("OPENAI_API_KEY", cfg.openai?.apiKey);
  credential("TYPESAFE_API_KEY", cfg.jev?.apiKey);
  if (!cli)
    for (const channel of ["telegram", "discord", "slack"] as const) {
      const c = cfg.channels?.[channel];
      if (!c) continue;
      const prefix = "TASUKE_" + channel.toUpperCase() + "_";
      credential(prefix + "TOKEN", c.token);
      set(prefix + "USERS", c.users.join(","));
      if ("team" in c) {
        credential(prefix + "APP_TOKEN", c.appToken);
        set(prefix + "TEAM", c.team);
      } else set(prefix + "OPERATOR", c.operator);
    }
  if (cfg.sandbox) {
    set("TASUKE_SBX", cfg.sandbox.enabled ? "1" : "0");
    for (const kit of ["general", "developer", "browser"] as const)
      set("TASUKE_SBX_" + kit.toUpperCase(), cfg.sandbox[kit]);
  }
  if (cfg.mcp && env.TASUKE_MCP_SERVERS === undefined) {
    const servers = Object.fromEntries(
      Object.entries(cfg.mcp.servers).map(
        ([name, endpoint]) => {
          if ("command" in endpoint) return [name, endpoint];
          let { url, token, tokenEnv, readOnly } = endpoint;
          if (typeof token === "string") {
            // Hex preserves case and distinguishes hyphens from underscores.
            tokenEnv = "TASUKE_MCP_SECRET_" + Buffer.from(name).toString("hex");
            set(tokenEnv, token);
          } else if (token) tokenEnv = token.env;
          return [name, { url, tokenEnv, readOnly }];
        },
      ),
    );
    set("TASUKE_MCP_SERVERS", JSON.stringify(servers));
  }
  Object.assign(env, updates);
  return file;
}
