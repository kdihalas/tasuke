import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as pause } from "node:timers/promises";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
  fauxToolCall,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
import { remember } from "../../packages/memory/index.ts";
import { rankSkills } from "../../packages/agents/rank.ts";
import { catalog } from "../../packages/skills/catalog.ts";
import { pending } from "../../packages/gateway/control.ts";

test("route unfamiliar shorthand and avoid noise for casual chat", () => {
  const rows = catalog();
  for (const [prompt, name] of [
    ["Diagnose CrashLoopBackOff", "kubernetes-debug"],
    ["Why is this HelmRelease stuck?", "gitops-reconciliation"],
    ["How much error budget is left?", "slo-burn"],
    ["Review this PR for me", "review"],
    ["Our production is down", "incident-triage"],
    ["Triage my inbox", "inbox-triage"],
    ["Investigate a slow query", "query-performance"],
  ])
    assert.equal(rankSkills(rows, prompt)[0]?.name, name, prompt);
  assert.deepEqual(rankSkills(rows, "Hello, how are you?"), []);
});
test(
  "older relevant memory, follow-up context and private consult round trip",
  { timeout: 20000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "tasuke-intel-"));
    const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
    const a = await openAssistant(join(dir, "store"), fake.provider, {
      provider: "test",
      modelId: "test",
    });
    t.after(async () => {
      await a.close();
      rmSync(dir, { recursive: true, force: true });
    });
    a.identity.save(
      "USER.md",
      "private-owner-pref",
      a.identity.read("USER.md").revision,
    );
    a.identity.save(
      "SOUL.md",
      "shared-personality",
      a.identity.read("SOUL.md").revision,
    );
    remember(a.db, "Aurora uses ap-northeast-1", "operator");
    for (let i = 0; i < 12; i++)
      remember(a.db, "Irrelevant budget " + i, "operator");
    const seen: string[] = [];
    fake.setResponses([
      (ctx) => {
        seen.push(JSON.stringify(ctx));
        return reply("Investigate pod events.");
      },
      (ctx) => {
        seen.push(JSON.stringify(ctx));
        return reply(
          [
            fauxToolCall("consult", {
              profile: "operator",
              brief:
                "Aurora pod restarts after rollout. What should we check first?",
            }),
          ],
          { stopReason: "toolUse" },
        );
      },
      (ctx) => {
        seen.push(JSON.stringify(ctx));
        return reply("Compare exit reason with the last healthy revision.");
      },
      (ctx) => {
        seen.push(JSON.stringify(ctx));
        return reply("Here is the combined answer.");
      },
    ]);
    await a.ask("Diagnose Aurora CrashLoopBackOff", "a");
    assert.ok(seen[0].includes("ap-northeast-1"));
    assert.ok(seen[0].includes("kubectl config current-context"));
    assert.ok(!seen[0].includes("Irrelevant budget"));
    assert.ok(!seen[0].includes("translate-localize"));
    const task = a.ask("Get a second opinion on it", "b");
    for (let i = 0; i < 100 && !pending(a).length; i++) await pause(20);
    const ticket = pending(a)[0];
    assert.equal(ticket?.tool, "consult");
    assert.equal(seen.length, 2);
    assert.ok(seen[1].includes("ap-northeast-1"));
    await a.decide(String(ticket.id), true, "test");
    assert.equal(await task, "Here is the combined answer.");
    assert.equal(seen.length, 4);
    assert.match(seen[0], /private-owner-pref/);
    assert.match(seen[2], /shared-personality/);
    assert.doesNotMatch(seen[2], /private-owner-pref/);
    assert.ok(seen[2].includes("reliability engineer"));
    assert.ok(!seen[2].includes("ap-northeast-1"));
    assert.ok(!seen[2].includes("Get a second opinion"));
    assert.ok(!seen[2].includes('"name":"consult"'));
    assert.ok(
      seen[3].includes("Compare exit reason with the last healthy revision."),
      seen[3].slice(-1100),
    );
  },
);
test(
  "a consultation can be declined after a restart without invoking the specialist",
  { timeout: 20000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "tasuke-consult-"));
    const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
    const open = () =>
      openAssistant(join(dir, "store"), fake.provider, {
        provider: "test",
        modelId: "test",
      });
    let a = await open();
    t.after(async () => {
      await a.close();
      rmSync(dir, { recursive: true, force: true });
    });
    fake.setResponses([
      reply(
        [
          fauxToolCall("consult", {
            profile: "reviewer",
            brief: "Check the proposed interface",
          }),
        ],
        { stopReason: "toolUse" },
      ),
      reply("Continuing without a specialist."),
    ]);
    const stop = new AbortController();
    const task = a
      .ask("Review this API", "review", { signal: stop.signal })
      .catch(() => null);
    for (let i = 0; i < 100 && !pending(a).length; i++) await pause(20);
    const id = pending(a)[0]?.id;
    assert.ok(id);
    stop.abort();
    await task;
    await a.close();
    a = await open();
    await a.decide(String(id), false, "test");
    assert.equal(
      await a.ask("Review this API", "review"),
      "Continuing without a specialist.",
    );
    assert.equal(fake.state.callCount, 2);
  },
);
