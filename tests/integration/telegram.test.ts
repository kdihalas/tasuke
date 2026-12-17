import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fauxProvider,
  fauxAssistantMessage,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
import {
  telegram,
  telegramConfig,
  splitReply,
  transport,
} from "../../packages/channels/telegram/telegram.ts";

const config = telegramConfig({
  TASUKE_TELEGRAM_TOKEN: "42:mock",
  TASUKE_TELEGRAM_USERS: "11,22",
})!;
const signal = new AbortController().signal;
const update = (id: number, user: number, text: string, type = "private") => ({
  update_id: id,
  message: {
    message_id: id,
    chat: { type, id: user },
    from: { id: user, is_bot: false },
    text,
  },
});

test("Telegram is opt-in and requires numeric user IDs", () => {
  assert.equal(telegramConfig({}), undefined);
  for (const users of ["", "@user", "0", "11,", "-42", "*"])
    assert.throws(() =>
      telegramConfig({
        TASUKE_TELEGRAM_TOKEN: "42:mock",
        TASUKE_TELEGRAM_USERS: users,
      }),
    );
  const text = "a".repeat(3999) + "😃日本語";
  assert.deepEqual(splitReply(text), ["a".repeat(3999), "😃日本語"]);
});

test("private routing isolates users and CLI, survives restart, ignores duplicates and resets", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-tg-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
  const answers: { chat_id: number; text: string }[] = [];
  const offsets: number[] = [];
  let batch = [
    update(1, 33, "deny"),
    update(2, 11, "deny", "group"),
    update(3, 11, "sakura"),
    update(3, 11, "sakura"),
    update(4, 22, "check"),
  ];
  const start = async () => {
    const assistant = await openAssistant(
      join(dir, "session.sqlite"),
      fake.provider,
      { provider: "test", modelId: "local" },
    );
    const gateway = telegram(
      join(dir, "telegram.sqlite"),
      assistant,
      config,
      transport(config.token, async (url, init) => {
        const body = JSON.parse(String(init?.body));
        if (String(url).endsWith("/getUpdates")) {
          offsets.push(body.offset);
          return Response.json({ ok: true, result: batch });
        }
        assert.ok(String(url).endsWith("/sendMessage"));
        answers.push(body);
        return Response.json({ ok: true, result: {} });
      }),
    );
    return {
      assistant,
      gateway,
      async close() {
        gateway.close();
        await assistant.close();
      },
    };
  };
  fake.setResponses(
    Array.from(
      { length: 5 },
      () => (context) =>
        fauxAssistantMessage(
          JSON.stringify(context.messages).includes("sakura")
            ? "known"
            : "fresh",
        ),
    ),
  );
  let service = await start();
  t.after(async () => {
    await service.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await service.gateway.poll(signal);
  assert.equal(await service.assistant.ask("check", "cli"), "fresh");
  await service.close();
  service = await start();
  batch = [
    update(4, 22, "check"),
    update(5, 11, "check"),
    update(6, 11, "/new"),
    update(7, 11, "check"),
  ];
  await service.gateway.poll(signal);
  assert.deepEqual(offsets, [0, 5]);
  assert.deepEqual(
    answers.map((a) => [a.chat_id, a.text]),
    [
      [11, "known"],
      [22, "fresh"],
      [11, "known"],
      [11, "Started a new conversation."],
      [11, "fresh"],
    ],
  );
  assert.equal(fake.state.callCount, 5);
});

test("a failed second Telegram chunk resumes after restart without regenerating", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasuke-retry-"));
  const fake = fauxProvider({
    provider: "test",
    models: [{ id: "local" }],
    tokensPerSecond: 100000,
    tokenSize: { min: 400, max: 400 },
  });
  const answer = "x".repeat(4000) + "終";
  fake.setResponses([fauxAssistantMessage(answer)]);
  const delivered: string[] = [];
  let fail = true;
  const run = async () => {
    const assistant = await openAssistant(
      join(dir, "session.sqlite"),
      fake.provider,
      { provider: "test", modelId: "local" },
    );
    const gateway = telegram(
      join(dir, "telegram.sqlite"),
      assistant,
      config,
      async (method, body) => {
        if (method === "getUpdates") return [update(8, 11, "long answer")];
        const { text } = body as { text: string };
        if (fail && text === "終") {
          fail = false;
          throw new Error("offline");
        }
        delivered.push(text);
      },
    );
    try {
      await gateway.poll(signal);
    } finally {
      gateway.close();
      await assistant.close();
    }
  };
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await assert.rejects(run(), /offline/);
  await run();
  assert.equal(delivered.join(""), answer);
  assert.equal(fake.state.callCount, 1);
});

test("only the configured operator can act on an owner approval", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tg-owner-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
  const assistant = await openAssistant(
    join(dir, "session.sqlite"),
    fake.provider,
    { provider: "test", modelId: "local" },
  );
  process.env.TASUKE_TELEGRAM_OPERATOR = "11";
  const calls: string[] = [];
  const gateway = telegram(
    join(dir, "telegram.sqlite"),
    {
      ...assistant,
      async decide(id, allow, actor) {
        calls.push(JSON.stringify([id, allow, actor]));
      },
    },
    config,
    async (method) =>
      method === "getUpdates"
        ? [
            update(1, 22, "/approve wrong"),
            update(2, 11, "/deny valid"),
            update(3, 11, "/approve wrong", "group"),
          ]
        : {},
  );
  t.after(async () => {
    gateway.close();
    await assistant.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await gateway.poll(signal);
  assert.deepEqual(calls, [JSON.stringify(["valid", false, "telegram:11"])]);
});

import { operator } from "../../packages/channels/telegram/operator.ts";
import { DatabaseSync } from "node:sqlite";
test("operator outbox resumes an admitted request without duplicate calls", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tg-outbox-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
  fake.setResponses([fauxAssistantMessage("done")]);
  const assistant = await openAssistant(
    join(dir, "session.sqlite"),
    fake.provider,
    { provider: "test", modelId: "local" },
  );
  const db = new DatabaseSync(join(dir, "operator.sqlite"));
  t.after(async () => {
    db.close();
    await assistant.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const sent: string[] = [];
  const open = () =>
    operator(db, assistant, "42", "11", async (text) => {
      sent.push(text);
    });
  await open().command("/ask hello", 9);
  await open().step(signal);
  await open().command("/ask hello", 9);
  await open().step(signal);
  await open().notify(signal);
  await open().notify(signal);
  assert.deepEqual(sent, ["done"]);
  assert.equal(fake.state.callCount, 1);
});
