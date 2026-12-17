import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
  fauxToolCall,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
import { database } from "../../packages/database/index.ts";
import {
  seed,
  available,
  readSkill,
  draft,
  publish,
  revisions,
} from "../../packages/skills/index.ts";
import { catalog, parseSkill } from "../../packages/skills/catalog.ts";

test("all built-ins have matching names, routing metadata and concrete instructions", () => {
  const files = catalog();
  assert.ok(files.length >= 72);
  assert.equal(new Set(files.map((f) => f.description)).size, files.length);
  for (const file of files) {
    assert.match(file.release, /^\d+\.\d+\.\d+$/);
    assert.ok(file.body.length > 400);
    assert.notEqual(file.category, "Custom");
  }
  for (const bad of [
    "# missing",
    "---\nname: test\n---\nBody",
    "---\nname: wrong\ndescription: Test\n---\nBody",
    "---\nname: test\nname: test\ndescription: x\n---\nBody",
    "---\nname: test\ndescription: x\n---\n",
  ]) {
    assert.throws(() => parseSkill("test", bad));
  }
});
test("upgrades stock review and preserves local overrides and drafts across restarts", () => {
  const db = database(":memory:");
  const add = db.prepare("INSERT INTO skills VALUES(?,1,?,'active',1)");
  add.run(
    "review",
    "Review a proposed change. Identify concrete regressions and missing tests. Rank findings by severity and give reproducible verification steps. Clearly mark unverified claims.",
  );
  add.run("daily-briefing", "Local morning summary.");
  seed(db);
  assert.match(String(readSkill(db, "review", true)), /^---\nname: review/);
  assert.match(
    String(readSkill(db, "daily-briefing", true)),
    /Local morning summary/,
  );
  assert.equal(readSkill(db, "daily-briefing", false), undefined);
  draft(db, "review", "Internal controls only.", "Team private");
  assert.equal(readSkill(db, "review", true), readSkill(db, "review", false));
  publish(db, "review", 2);
  seed(db);
  seed(db);
  assert.equal(readSkill(db, "review", false), undefined);
  assert.equal(available(db, true, "private")[0]?.name, "review");
  assert.equal(
    available(db, true, "kubernetes pending")[0]?.name,
    "kubernetes-debug",
  );
  assert.equal(revisions(db).length, catalog().length + 1);
  publish(db, "review", 1);
  assert.ok(readSkill(db, "review", false));
  assert.throws(() => draft(db, "bad--name", "body"));
  assert.throws(() =>
    draft(db, "name", "---\nname: other\ndescription: test\n---\nbody"),
  );
  db.close();
});
test("a delegated Pi conversation discovers and loads a built-in without private skills", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-skills-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
  const a = await openAssistant(join(dir, "journal"), fake.provider, {
    provider: "test",
    modelId: "local",
  });
  t.after(async () => {
    await a.close();
    rmSync(dir, { recursive: true, force: true });
  });
  draft(a.db, "my-secret", "private-procedure", "sensitive-description");
  publish(a.db, "my-secret", 1);
  const calls: string[] = [];
  fake.setResponses([
    (ctx) => {
      calls.push(JSON.stringify(ctx));
      return reply([fauxToolCall("list_skills", { query: "webhook" })], {
        stopReason: "toolUse",
      });
    },
    (ctx) => {
      calls.push(JSON.stringify(ctx));
      return reply([fauxToolCall("read_skill", { name: "webhook-design" })], {
        stopReason: "toolUse",
      });
    },
    (ctx) => {
      calls.push(JSON.stringify(ctx));
      return reply([fauxToolCall("read_skill", { name: "my-secret" })], {
        stopReason: "toolUse",
      });
    },
    (ctx) => {
      calls.push(JSON.stringify(ctx));
      return reply("ok");
    },
  ]);
  const conversationId = await a.createConversation();
  assert.equal(
    await a.ask("Review this event handler", "test", { conversationId }),
    "ok",
  );
  assert.doesNotMatch(calls[0], /untouched request body/);
  assert.match(calls[1], /webhook-design/);
  assert.match(calls[2], /untouched request body/);
  assert.match(calls[3], /No active skill/);
  assert.doesNotMatch(
    calls.join(""),
    /private-procedure|sensitive-description/,
  );
});
