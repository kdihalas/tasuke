import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
  fauxToolCall,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
import {
  jev,
  unavailable,
  type JevOptions,
} from "../../packages/decisions/index.ts";
import { remember } from "../../packages/memory/index.ts";
import { draft, publish } from "../../packages/skills/index.ts";

const model = { provider: "test", modelId: "local" };
const provider = () =>
  fauxProvider({ provider: "test", models: [{ id: "local" }] });
function answer(skill = "kubernetes-debug") {
  return Response.json({
    model: "jev-latest",
    answers: {
      skill: { type: "choice", choice: skill, confidence: 0.9 },
      specialist: { type: "choice", choice: "operator", confidence: 0.8 },
      complexity: { type: "score", score: 1.8 },
      memory: { type: "noul", noul: 0.1 },
    },
  });
}
test("Jev SDK routing is mandatory, semantic, private and reused across tool steps", async (t) => {
  assert.throws(() => jev({ apiKey: " " }), /TYPESAFE_API_KEY/);
  const dir = mkdtempSync(join(tmpdir(), "jev-"));
  const fake = provider();
  const calls: string[] = [];
  const router: JevOptions = {
    apiKey: "test-key",
    http: async (url, init) => {
      assert.ok(String(url).endsWith("/v1/systemone"));
      calls.push(String(init?.body));
      return answer();
    },
  };
  const a = await openAssistant(join(dir, "db"), fake.provider, model, router);
  t.after(async () => {
    await a.close();
    rmSync(dir, { recursive: true, force: true });
  });
  a.identity.save(
    "USER.md",
    "owner-private",
    a.identity.read("USER.md").revision,
  );
  remember(a.db, "checkout hidden-fact", "test");
  draft(a.db, "hidden-skill", "body", "private-description");
  publish(a.db, "hidden-skill", 1);
  const seen: string[] = [];
  fake.setResponses([
    (ctx) => {
      seen.push(JSON.stringify(ctx));
      return reply([fauxToolCall("list_skills", { query: "webhook" })], {
        stopReason: "toolUse",
      });
    },
    reply("OK"),
    (ctx) => {
      seen.push(JSON.stringify(ctx));
      return reply("guest");
    },
  ]);
  assert.equal(
    await a.ask(
      "checkout keeps dying every thirty seconds token=secret-marker",
      "one",
    ),
    "OK",
  );
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(calls[0]).model, "jev-latest");
  assert.ok(
    Object.keys(JSON.parse(calls[0]).questions.skill.criteria).length >= 73,
  );
  assert.doesNotMatch(
    calls[0],
    /owner-private|hidden-fact|hidden-skill|private-description|secret-marker/,
  );
  assert.match(seen[0], /kubectl config current-context/);
  assert.match(seen[0], /operator/);
  assert.match(seen[0], /owner-private/);
  assert.doesNotMatch(seen[0], /hidden-fact/);
  await a.ask("checkout keeps dying every thirty seconds", "guest", {
    conversationId: await a.createConversation(),
  });
  assert.equal(calls.length, 2);
  assert.doesNotMatch(seen[1], /owner-private/);
  assert.equal(JSON.parse(calls[1]).state.scope, "isolated");
});
test(
  "invalid and unavailable Jev prevent provider dispatch and fresh requests recover",
  { timeout: 15000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "jev-failure-"));
    const fake = provider();
    let attempt = 0;
    const router: JevOptions = {
      apiKey: "test-key",
      http: async () => {
        attempt++;
        if (attempt === 1) return answer("invalid-skill");
        if (attempt === 2)
          return new Response("sensitive error", { status: 503 });
        return answer("none");
      },
    };
    const a = await openAssistant(
      join(dir, "db"),
      fake.provider,
      model,
      router,
    );
    t.after(async () => {
      await a.close();
      rmSync(dir, { recursive: true, force: true });
    });
    fake.setResponses([reply("recovered")]);
    for (const id of ["bad", "down"]) {
      await assert.rejects(a.ask("hello", id), { message: unavailable });
      assert.equal(fake.state.callCount, 0);
    }
    assert.equal(await a.ask("try again", "next"), "recovered");
    assert.equal(fake.state.callCount, 1);
    assert.equal(attempt, 3);
  },
);
