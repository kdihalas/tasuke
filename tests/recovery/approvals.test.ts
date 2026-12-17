import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
  fauxToolCall,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
import { recall } from "../../packages/memory/index.ts";
test(
  "approval survives shutdown and is consumed only once",
  { timeout: 20000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "tasuke-"));
    const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
    const open = () =>
      openAssistant(join(dir, "store"), fake.provider, {
        provider: "test",
        modelId: "local",
      });
    fake.setResponses([
      reply([fauxToolCall("remember", { fact: "sakura" })], {
        stopReason: "toolUse",
      }),
      reply("saved"),
      reply([fauxToolCall("remember", { fact: "denied" })], {
        stopReason: "toolUse",
      }),
      reply("done"),
    ]);
    let a = await open();
    t.after(async () => {
      await a.close();
      rmSync(dir, { recursive: true, force: true });
    });
    async function pending() {
      for (let i = 0; i < 150; i++) {
        const row = a.db
          .prepare("SELECT id FROM approvals WHERE status='pending'")
          .get();
        if (row) return String(row.id);
        await wait(20);
      }
      throw new Error("No pending approval");
    }
    const stop = new AbortController();
    const previous = a
      .ask("remember", "req", { signal: stop.signal })
      .catch(() => null);
    const id = await pending();
    assert.deepEqual(recall(a.db, "sakura"), []);
    stop.abort();
    await previous;
    await a.close();
    a = await open();
    await a.decide(id, true, "operator");
    await assert.rejects(a.decide(id, true, "operator"));
    assert.equal(await a.ask("remember", "req"), "saved");
    assert.equal(recall(a.db, "sakura").length, 1);
    const next = a.ask("again", "second");
    await a.decide(await pending(), false, "operator");
    await next;
    assert.equal(recall(a.db, "denied").length, 0);
  },
);
