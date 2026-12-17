import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
import { server } from "../../apps/server/server.ts";
import { identityStore } from "../../packages/agents/identity.ts";

test("identity preserves lowercase profiles, rejects stale edits and refuses symlinks", (t) => {
  const home = mkdtempSync(join(tmpdir(), "tasuke-files-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "user.md"), "Existing profile");
  const store = identityStore(home);
  assert.equal(store.prompt("USER.md"), "Existing profile");
  assert.equal(statSync(join(home, "SOUL.md")).mode & 0o777, 0o600);
  const before = store.read("USER.md");
  assert.ok(store.save("USER.md", "New profile", before.revision));
  assert.equal(store.save("USER.md", "Overwrite", before.revision), false);
  assert.equal(identityStore(home).prompt("USER.md"), "New profile");
  rmSync(join(home, "user.md"));
  symlinkSync("SOUL.md", join(home, "USER.md"));
  assert.throws(() => store.read("USER.md"));
});
test("live personality is shared but the profile stays outside other conversations and state", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "tasuke-identity-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
  const a = await openAssistant(join(home, "journal"), fake.provider, {
    provider: "test",
    modelId: "test",
  });
  const token = "t".repeat(48),
    headers = { authorization: "Bearer " + token };
  const app = server(a, token);
  t.after(async () => {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  });
  assert.equal(a.identity.prompt("USER.md"), "");
  const url = "/v1/identity/USER.md";
  assert.equal((await app.inject({ url })).statusCode, 401);
  assert.equal(
    (await app.inject({ url: "/v1/identity/journal", headers })).statusCode,
    400,
  );
  const revision = (await app.inject({ url, headers })).json().revision;
  const update = {
    url,
    headers,
    method: "POST" as const,
    payload: { text: "private-marker-23", revision },
  };
  assert.equal((await app.inject(update)).statusCode, 200);
  assert.equal((await app.inject(update)).statusCode, 409);
  assert.doesNotMatch(
    (await app.inject({ url: "/v1/state", headers })).body,
    /private-marker/,
  );
  const seen: string[] = [];
  fake.setResponses(
    Array.from({ length: 3 }, () => (ctx) => {
      seen.push(JSON.stringify(ctx));
      return reply("OK");
    }),
  );
  writeFileSync(join(home, "SOUL.md"), "shared-voice-one");
  await a.ask("Hello", "a");
  writeFileSync(join(home, "SOUL.md"), "shared-voice-two");
  await a.ask("Hello", "b", { conversationId: await a.createConversation() });
  writeFileSync(join(home, "USER.md"), "edited-marker");
  await a.ask("Hello", "c");
  assert.match(seen[0], /shared-voice-one/);
  assert.match(seen[0], /private-marker-23/);
  assert.match(seen[1], /shared-voice-two/);
  assert.doesNotMatch(seen[1], /private-marker-23/);
  assert.match(seen[2], /edited-marker/);
  assert.match(seen[2], /shared-voice-two/);
  assert.doesNotMatch(seen[2], /private-marker-23/);
});
