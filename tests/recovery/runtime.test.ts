import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fauxProvider,
  fauxAssistantMessage,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../assistant.ts";

test("a retry reuses the answer across restarts and a follow-up sees history", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
  const open = () =>
    openAssistant(join(dir, "test.sqlite"), fake.provider, {
      provider: "test",
      modelId: "local",
    });
  fake.setResponses([
    fauxAssistantMessage("saved"),
    (context) =>
      fauxAssistantMessage(
        JSON.stringify(context.messages).includes("sakura") ? "yes" : "no",
      ),
  ]);
  const first = await open();
  try {
    await assert.rejects(first.ask(" ", "0"), /Empty/);
    assert.equal(await first.ask("remember sakura", "1"), "saved");
  } finally {
    await first.close();
  }
  const next = await open();
  try {
    assert.equal(await next.ask("remember sakura", "1"), "saved");
    assert.equal(await next.ask("do you remember?", "2"), "yes");
    assert.equal(fake.state.callCount, 2);
  } finally {
    await next.close();
  }
});

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test(
  "recover an in-flight generation after abrupt process exit",
  { timeout: 45000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "tasuke-crash-"));
    t.after(() => rmSync(dir, { force: true, recursive: true }));
    const path = join(dir, "session.sqlite");
    const child = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./crash.ts", import.meta.url)), path],
      { timeout: 45000 },
    );
    assert.equal(child.status, 42, child.stderr.toString());
    const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
    fake.setResponses([fauxAssistantMessage("recovered")]);
    const { openAssistant: resume } = await import(
      "../../packages/runtime/runtime.ts"
    );
    let routingCalls = 0;
    const assistant = await resume(
      path,
      fake.provider,
      {
        provider: "test",
        modelId: "local",
      },
      {
        apiKey: "offline",
        http: async () => {
          routingCalls++;
          throw Error("Expected cached route");
        },
      },
    );
    try {
      assert.equal(await assistant.ask("recover me", "crash"), "recovered");
      assert.equal(fake.state.callCount, 1);
      assert.equal(routingCalls, 0);
    } finally {
      await assistant.close();
    }
  },
);
