import { execa } from "execa";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { DB } from "@tasuke/database/index.ts";
import { hostEnv } from "@tasuke/credentials/index.ts";
import { field } from "@tasuke/config/index.ts";
export type Runner = (
  args: string[],
  cwd: string,
  signal?: AbortSignal,
) => Promise<string>;
export const run: Runner = async (args, cwd, signal) => {
  const result = await execa("sbx", args, {
    cwd,
    extendEnv: false,
    env: hostEnv(),
    timeout: 180000,
    cancelSignal: signal,
    maxBuffer: 1000000,
    reject: false,
  });
  if (result.failed) throw new Error("SBX " + args[0] + " failed");
  return result.stdout.slice(-30000);
};
export async function sandbox(
  db: DB,
  kit: string,
  command: string,
  signal?: AbortSignal,
  exec = run,
) {
  if (!["general", "developer", "browser"].includes(kit))
    throw new Error("Unknown kit");
  field(command, 12000);
  const name = "tasuke-" + randomUUID();

  const mixin = fileURLToPath(
    new URL("../../../kits/" + kit + "/", import.meta.url),
  );
  const base = process.env["TASUKE_SBX_" + kit.toUpperCase()] || "shell";
  if (!/^[a-zA-Z0-9][\w./:@-]*$/.test(base))
    throw new Error("Invalid kit reference");
  const cwd = mkdtempSync(join(tmpdir(), "tasuke-"));
  const mark = (state: string) =>
    db
      .prepare("INSERT OR REPLACE INTO sandboxes VALUES(?,?,?,?)")
      .run(name, kit, state, Date.now());
  mark("creating");
  let created = false;
  try {
    await exec(
      ["create", "--no-input", "--name", name, base, "--kit", mixin],
      cwd,
      signal,
    );
    created = true;
    mark("running");
    return await exec(["exec", name, "sh", "-lc", command], cwd, signal);
  } finally {
    if (created) {
      try {
        await exec(["rm", "--force", name], cwd);
        mark("removed");
      } catch {
        mark("cleanup_needed");
      }
    } else mark("check_creation");
    rmSync(cwd, { recursive: true, force: true });
  }
}
export async function cleanup(db: DB, name: string, exec = run) {
  if (
    !/^tasuke-[a-f0-9-]{36}$/.test(name) ||
    !db
      .prepare(
        "SELECT name FROM sandboxes WHERE name=? AND state IN ('cleanup_needed','check_creation')",
      )
      .get(name)
  )
    throw new Error("Not a stale sandbox");
  await exec(["rm", "--force", name], tmpdir());
  db.prepare("UPDATE sandboxes SET state='removed' WHERE name=?").run(name);
}
