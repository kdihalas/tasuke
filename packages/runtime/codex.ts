import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { InMemoryCredentialStore } from "@earendil-works/pi-ai";

const providerId = "openai-codex";

export function readCodexCredential(home: string) {
  try {
    const value = JSON.parse(readFileSync(join(home, "codex-auth.json"), "utf8"));
    if (
      value?.type === "oauth" &&
      typeof value.access === "string" && value.access &&
      typeof value.refresh === "string" && value.refresh &&
      Number.isFinite(value.expires)
    ) return value as import("@earendil-works/pi-ai").OAuthCredential;
    throw Error("Invalid credentials");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw Error("Cannot read Tasuke ChatGPT credentials. Repair the file or run pnpm config:login again after moving it aside.");
  }
}

// Call under the Tasuke storage lock so a login and daemon cannot rotate the same token.
export async function codexCredentials(home: string) {
  const path = join(home, "codex-auth.json");
  const store = new InMemoryCredentialStore();
  await store.modify(providerId, async () => readCodexCredential(home));
  const modify = store.modify.bind(store);
  store.modify = (id, fn, options) => modify(id, async (current) => {
    const next = await fn(current);
    if (id === providerId && next && next !== current) {
      const tmp = path + "." + randomUUID();
      try {
        writeFileSync(tmp, JSON.stringify(next), { flag: "wx", mode: 0o600 });
        renameSync(tmp, path);
      } finally {
        rmSync(tmp, { force: true });
      }
    }
    return next;
  }, options);
  return store;
}
