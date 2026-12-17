import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { database } from "../../packages/database/index.ts";
import { sandbox, cleanup } from "../../packages/sandbox/sbx/index.ts";
import { draft, publish } from "../../packages/skills/index.ts";
import {
  workers,
  due,
  schedule,
  enqueue,
} from "../../packages/scheduler/index.ts";
import { direct } from "../../packages/gateway/channels.ts";
import { setTimeout as wait } from "node:timers/promises";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
test("skill version activation, rollback and invalid version transaction", () => {
  const db = database(":memory:");
  draft(db, "test", "one");
  publish(db, "test", 1);
  draft(db, "test", "two");
  publish(db, "test", 2);
  assert.throws(() => publish(db, "test", 9));
  assert.equal(
    String(
      db.prepare("SELECT body FROM skills WHERE status='active'").get()?.body,
    )
      .trim()
      .split("\n")
      .at(-1),
    "two",
  );
  publish(db, "test", 1);
  assert.equal(
    String(
      db.prepare("SELECT body FROM skills WHERE status='active'").get()?.body,
    )
      .trim()
      .split("\n")
      .at(-1),
    "one",
  );
  db.close();
});
test("SBX command stays in guest and cleanup is restricted to tracked stale sandboxes", async () => {
  const db = database(":memory:");
  const calls: string[][] = [];
  const cmd = "printf '%s' hello";
  assert.equal(
    await sandbox(db, "developer", cmd, undefined, async (args) => {
      calls.push(args);
      if (args[0] === "rm") throw Error();
      return "hello";
    }),
    "hello",
  );
  const name = calls[0][3];
  assert.deepEqual(calls[1], ["exec", name, "sh", "-lc", cmd]);
  assert.deepEqual(calls[2], ["rm", "--force", name]);
  await assert.rejects(cleanup(db, "untracked"));
  await cleanup(db, name, async () => "");
  await assert.rejects(cleanup(db, name));
  db.close();
});
test(
  "real Docker SBX roundtrip",
  { skip: process.env.TASUKE_TEST_SBX !== "1" },
  async () => {
    const db = database(":memory:");
    try {
      assert.match(await sandbox(db, "general", "echo tasuke-ok"), /tasuke-ok/);
      assert.equal(
        db.prepare("SELECT state FROM sandboxes").get()?.state,
        "removed",
      );
    } finally {
      db.close();
    }
  },
);
test("calendar deduplication, restart, parallel agents and channel isolation", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-workers-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
  fake.setResponses(Array.from({ length: 4 }, () => reply("completed")));
  const a = await openAssistant(join(dir, "test"), fake.provider, {
    provider: "test",
    modelId: "test",
  });
  const db = a.db;
  const at = Date.UTC(2025, 0, 1);
  schedule(db, "hello", "researcher", "0 10 * * *", "Asia/Tokyo", at);
  due(db, at + 3600000);
  due(db, at + 3600000);
  assert.equal(db.prepare("SELECT count(*) n FROM jobs").get()?.n, 1);
  db.exec("DELETE FROM schedules; UPDATE jobs SET state='running'");
  enqueue(db, "review", "reviewer");
  const pool = workers(db, a);
  t.after(async () => {
    await pool.close();
    await a.close();
    rmSync(dir, { recursive: true, force: true });
  });
  pool.tick();
  for (
    let i = 0;
    i < 100 &&
    db.prepare("SELECT count(*) n FROM jobs WHERE state='done'").get()?.n !== 2;
    i++
  )
    await wait(30);
  assert.equal(
    db
      .prepare(
        "SELECT count(distinct conversation) n FROM jobs WHERE state='done'",
      )
      .get()?.n,
    2,
  );
  const replies: string[] = [];
  for (const channel of ["slack", "discord"]) {
    const send = direct(a, channel, ["alice"], async (_, text) => {
      replies.push(text);
    });
    await send("bob", "1", "no");
    await send("alice", "2", "hi");
  }
  assert.deepEqual(replies, ["completed", "completed"]);
  assert.equal(
    db.prepare("SELECT count(distinct conversation) n FROM routes").get()?.n,
    2,
  );
});

import { action } from "../../packages/gateway/control.ts";
import { recall } from "../../packages/memory/index.ts";
test("operator editing and forgetting refresh the search index", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-fts-"));
  const f = fauxProvider({ provider: "test", models: [{ id: "test" }] });
  const a = await openAssistant(join(dir, "test"), f.provider, {
    provider: "test",
    modelId: "test",
  });
  t.after(async () => {
    await a.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await action(a, { type: "remember", content: "Ueno" });
  await action(a, { type: "edit", id: "1", content: "Nezu" });
  assert.equal(recall(a.db, "Ueno").length, 0);
  assert.equal(recall(a.db, "Nezu").length, 1);
  await action(a, { type: "forget", id: "1" });
  assert.equal(recall(a.db, "Nezu").length, 0);
});
