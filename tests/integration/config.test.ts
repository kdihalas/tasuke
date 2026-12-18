import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  readFileSync,
  statSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { loadConfig, initConfig } from "../../packages/config/file.ts";
import { codexCredentials, readCodexCredential } from "../../packages/runtime/codex.ts";
import { mcpServers } from "../../packages/mcp/index.ts";
const run = promisify(execFile);
function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-config-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "config.json");
  return {
    dir,
    file,
    write: (data: unknown) =>
      writeFileSync(file, JSON.stringify(data), { mode: 0o600 }),
  };
}
test("private starter is exclusive and startup can use a single JSON file", async (t) => {
  const { dir, file, write } = setup(t);
  const env = { TASUKE_HOME: dir };
  assert.equal(loadConfig(env), undefined);
  assert.equal(initConfig(env), file);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.throws(() => initConfig(env), /EEXIST/);
  const initial = JSON.parse(readFileSync(file, "utf8"));
  assert.match(initial.server.token, /^[0-9a-f]{64}$/);
  write({
    ...initial,
    openai: { apiKey: "inline-openai" },
    jev: { apiKey: "inline-jev" },
    mcp: {
      servers: {
        demo: { url: "https://demo.example/mcp", token: "private-token", readOnly: [{ name: "status", args: {}, description: "Read public status" }] },
        local: { command: "npx", args: ["-y", "test-fixture"], passEnv: ["TYPESAFE_API_KEY"] },
      },
    },
  });
  const { stdout, stderr } = await run(
    process.execPath,
    ["apps/server/config.ts", "check"],
    { env },
  );
  assert.match(stdout, /Validated/);
  assert.doesNotMatch(stdout + stderr, /inline-|private-token/);
  assert.ok(!stdout.includes(initial.server.token));
  const target: NodeJS.ProcessEnv = { ...env };
  loadConfig(target);
  assert.equal(target.OPENAI_API_KEY, "inline-openai");
  assert.equal(target.TYPESAFE_API_KEY, "inline-jev");
  assert.deepEqual(mcpServers(target).names, ["demo", "local"]);
  assert.deepEqual(JSON.parse(target.TASUKE_MCP_SERVERS!).local, { command: "npx", args: ["-y", "test-fixture"], passEnv: ["TYPESAFE_API_KEY"] });
  assert.ok(!target.TASUKE_MCP_SERVERS?.includes("private-token"));
});
test("Codex startup uses stored OAuth credentials without an OpenAI API key", async (t) => {
  const { dir, write } = setup(t);
  write({
    server: { token: "w".repeat(40) },
    openai: { provider: "openai-codex", apiKey: { env: "MISSING" } },
    jev: { apiKey: "test-jev" },
  });
  const check = () => run(process.execPath, ["apps/server/config.ts", "check"], { env: { TASUKE_HOME: dir } });
  await assert.rejects(check(), /pnpm config:login/);
  const store = await codexCredentials(dir);
  const oauth = { type: "oauth", access: "test-access", refresh: "test-refresh", expires: Date.now() + 60_000 } as const;
  await store.modify("openai-codex", async () => oauth);
  const reopened = await codexCredentials(dir);
  assert.deepEqual(await reopened.read("openai-codex"), oauth);
  await reopened.modify("openai-codex", async () => ({ ...oauth, refresh: "rotated" }));
  assert.equal(readCodexCredential(dir)?.refresh, "rotated");
  assert.equal(statSync(join(dir, "codex-auth.json")).mode & 0o777, 0o600);
  const { stdout, stderr } = await check();
  assert.match(stdout, /Validated/);
  assert.doesNotMatch(stdout + stderr, /test-access|rotated/);
});

test("example supports overrides, arrays, MCP references and kit settings", () => {
  const env: NodeJS.ProcessEnv = {
    TASUKE_CONFIG: "config.example.json",
    TASUKE_PORT: "9999",
    TASUKE_TOKEN: "s".repeat(48),
    TASUKE_MODEL: "other",
    OPENAI_API_KEY: "fake",
    TYPESAFE_API_KEY: "fake",
    TASUKE_TELEGRAM_TOKEN: "42:fake",
    TASUKE_DISCORD_TOKEN: "fake",
    TASUKE_SLACK_TOKEN: "fake",
    TASUKE_SLACK_APP_TOKEN: "fake",
    ISSUES_MCP_TOKEN: "secret",
    TASUKE_SEARXNG_URL: "https://override.example.org/search",
  };
  loadConfig(env);
  assert.equal(env.TASUKE_PORT, "9999");
  assert.equal(env.TASUKE_MODEL, "other");
  assert.equal(env.TASUKE_DISCORD_OPERATOR, "1234567890123456789");
  assert.equal(env.TASUKE_SLACK_USERS, "U12345678");
  assert.equal(env.TASUKE_SBX, "0");
  assert.equal(env.TASUKE_SEARXNG_URL, "https://override.example.org/search");
  assert.equal(env.TASUKE_SBX_BROWSER, "shell");
  assert.deepEqual(mcpServers(env).names, ["issues", "local"]);
});
test("invalid settings fail atomically without echoing credentials", (t) => {
  const { file, write } = setup(t);
  const env = { TASUKE_CONFIG: file };
  assert.throws(() => loadConfig(env), /Cannot read/);
  writeFileSync(file, '{"marker":secret-value}');
  assert.throws(() => loadConfig(env), /Invalid JSON/);
  for (const invalid of [
    { server: { port: 100000 } },
    { cli: { url: "http://insecure.example.org" } },
    { sandbox: { enabled: "false" } },
    { typo: "secret-value" },
    { jev: { apiKey: { env: "UNKNOWN" } } },
    { channels: { discord: { token: "secret-value", users: [123] } } },
  ]) {
    write({ openai: { apiKey: "secret-value" }, ...invalid });
    assert.throws(
      () => loadConfig(env),
      (e) => e instanceof Error && !e.message.includes("secret-value"),
    );
    assert.deepEqual(env, { TASUKE_CONFIG: file });
  }
});
test("remote clients only resolve the shared token while local clients resolve provider credentials", (t) => {
  const { file, dir, write } = setup(t);
  write({
    dataDir: "state",
    server: { token: { env: "WEB_SECRET" } },
    cli: { url: "http://127.0.0.1:4381" },
    openai: { apiKey: { env: "MODEL_KEY" } },
    jev: { apiKey: { env: "JEV_KEY" } },
  });
  const env: NodeJS.ProcessEnv = {
    TASUKE_CONFIG: file,
    WEB_SECRET: "w".repeat(40),
  };
  loadConfig(env, true);
  assert.equal(env.TASUKE_TOKEN, env.WEB_SECRET);
  assert.equal(env.TASUKE_HOME, join(dir, "state"));
  assert.equal(env.TASUKE_URL, "http://127.0.0.1:4381");
  assert.throws(
    () => loadConfig({ TASUKE_CONFIG: file, WEB_SECRET: "fake" }, false),
    /OPENAI_API_KEY/,
  );
});
