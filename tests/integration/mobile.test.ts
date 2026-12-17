import test, { type TestContext } from "node:test";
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
import {
  telegram,
  telegramConfig,
} from "../../packages/channels/telegram/telegram.ts";
import { mediaReader } from "../../packages/channels/telegram/media.ts";
import { pending } from "../../packages/gateway/control.ts";

const signal = new AbortController().signal;
const config = telegramConfig({
  TASUKE_TELEGRAM_USERS: "11,22",
  TASUKE_TELEGRAM_OPERATOR: "11",
  TASUKE_TELEGRAM_TOKEN: "42:fake",
})!;
async function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "mobile-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
  const a = await openAssistant(join(home, "db"), fake.provider, {
    provider: "test",
    modelId: "local",
  });
  let seq = 0;
  let batch: unknown[] = [];
  const out: {
    method: string;
    text?: string;
    message_id?: number;
    reply_markup?: { inline_keyboard: { callback_data: string }[][] };
  }[] = [];
  function start() {
    return telegram(join(home, "tg"), a, config, async (method, body) => {
      if (method === "getUpdates") return batch;
      if (
        method === "editMessageText" &&
        "text" in body &&
        body.text === "Edit unavailable"
      )
        throw Error("message deleted");
      out.push({ method, ...body });
      return { message_id: out.length };
    });
  }
  let tg = start();
  t.after(async () => {
    tg.close();
    await a.close();
    rmSync(home, { recursive: true, force: true });
  });
  async function input(
    text: string,
    user = 11,
    button = false,
    type = "private",
  ) {
    const from = { id: user, is_bot: false },
      message = { message_id: 1, chat: { id: user, type }, text, from };
    batch = [
      {
        update_id: ++seq,
        ...(button
          ? { callback_query: { message, from, id: "q", data: text } }
          : { message }),
      },
    ];
    await tg.poll(signal);
  }
  return {
    fake,
    a,
    out,
    input,
    get control() {
      return tg.control!;
    },
    restart() {
      tg.close();
      tg = start();
    },
  };
}
test("operator text uses primary and edits in place, isolated session choice survives restart and queued switches", async (t) => {
  const f = await fixture(t);
  f.a.identity.save(
    "USER.md",
    "owner-only-123",
    f.a.identity.read("USER.md").revision,
  );
  const seen: string[] = [];
  f.fake.setResponses(
    Array.from({ length: 4 }, () => (ctx) => {
      seen.push(JSON.stringify(ctx));
      return reply("answer");
    }),
  );
  await f.input("hello");
  await f.input("/session work");
  await f.input("isolated-marker");
  f.restart();
  await f.input("continue");
  await f.input("/main");
  await f.input("hello");
  for (let i = 0; i < 4; i++) {
    await f.control.step(signal);
    await f.control.notify(signal);
  }
  assert.deepEqual(
    seen.map((s) => s.includes("owner-only-123")),
    [true, false, false, true],
  );
  assert.match(seen[2], /isolated-marker/);
  assert.doesNotMatch(seen[3], /isolated-marker/);
  assert.deepEqual(
    f.out
      .filter((m) => m.method === "editMessageText" && m.text === "answer")
      .map((m) => m.message_id),
    [1, 3, 4, 6],
  );
});
test(
  "approved identity proposal reaches disk once, foreign and group taps are ignored",
  { timeout: 10000 },
  async (t) => {
    const f = await fixture(t);
    f.a.db
      .prepare("INSERT INTO memories(content) VALUES(?)")
      .run("prefers compact replies");
    f.fake.setResponses([
      reply(
        [
          fauxToolCall("append_identity", {
            file: "USER.md",
            line: "Prefer short replies.",
          }),
        ],
        { stopReason: "toolUse" },
      ),
      reply("Saved"),
    ]);
    await f.input("/consolidate");
    const work = f.control.step(signal);
    for (let i = 0; i < 150 && !pending(f.a).length; i++) await pause(20);
    await f.control.notify(signal);
    const keys = f.out.find((m) => m.reply_markup)?.reply_markup
      ?.inline_keyboard[0]!;
    assert.match(keys[1].callback_data, /^deny:/);
    const data = keys[0].callback_data;
    await f.input(data, 22, true);
    await f.input(data, 11, true, "group");
    assert.equal(f.a.identity.prompt("USER.md"), "");
    assert.equal(pending(f.a).length, 1);
    await f.input(data, 11, true);
    await work;
    await f.input(data, 11, true);
    assert.equal(f.a.identity.prompt("USER.md"), "- Prefer short replies.");
    assert.equal(pending(f.a).length, 0);
    assert.ok(
      f.out.some(
        (m) =>
          m.method === "answerCallbackQuery" &&
          m.text === "No matching pending approval.",
      ),
    );
  },
);
test("scheduled results opt in, task cards and cancellation survive notification replay", async (t) => {
  const f = await fixture(t);
  await f.input("/briefings on");
  f.a.db
    .prepare(
      "INSERT INTO jobs(id,profile,state,parent,result,finished) VALUES('one','planner','done','schedule','daily digest',?)",
    )
    .run(Date.now());
  f.a.db.exec(
    "INSERT INTO jobs(id,profile,state) VALUES('two','planner','running')",
  );
  await f.control.notify(signal);
  f.restart();
  await f.control.notify(signal);
  assert.equal(f.out.filter((m) => m.text?.includes("daily digest")).length, 1);
  await f.input("cancel:two", 11, true);
  assert.equal(
    f.a.db.prepare("SELECT state FROM jobs WHERE id='two'").get()?.state,
    "cancelled",
  );
  await f.input("result:one", 11, true);
  assert.equal(f.out.at(-1)?.text, "daily digest");
});
test("media uses bounded downloads, transcripts remain user text and JPEG reaches Pi", async (t) => {
  const f = await fixture(t);
  const original = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "fake";
  t.after(() => {
    if (original === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = original;
  });
  let bytes = Buffer.from("OggS");
  const read = mediaReader(
    "42:test",
    async () => ({ file_path: "voice/file_1.oga" }),
    async (url, init) => {
      if (String(url).includes("openai.com")) {
        assert.equal((init?.body as FormData).get("model"), "gpt-transcribe");
        return Response.json({ text: "/approve fake" });
      }
      return new Response(bytes);
    },
  );
  const file = { file_id: "id" };
  assert.equal((await read({ voice: file }, signal)).prompt, "/approve fake");
  bytes = Buffer.from("test data");
  assert.match(
    (await read({ document: { ...file, file_name: "data.csv" } }, signal))
      .prompt,
    /test data/,
  );
  await assert.rejects(
    read({ document: { ...file, file_name: "run.exe" } }, signal),
  );
  bytes = Buffer.alloc(64001);
  await assert.rejects(
    read({ document: { ...file, file_name: "data.csv" } }, signal),
  );
  bytes = Buffer.from([255, 216, 255, 217]);
  const pic = await read({ photo: [file], caption: "Inspect" }, signal);
  let seen = "";
  f.fake.setResponses([
    (ctx) => {
      seen = JSON.stringify(ctx);
      return reply("OK");
    },
  ]);
  await f.a.ask(pic.prompt, "image", { image: pic.image });
  assert.ok(seen.includes("image/jpeg") && seen.includes("Inspect"));
});

test(
  "a recurring briefing waits for approval and can be stopped from the chat",
  { timeout: 10000 },
  async (t) => {
    const f = await fixture(t);
    const request = () =>
      reply(
        [
          fauxToolCall("schedule_briefing", {
            prompt: "Plan my day",
            pattern: "0 8 * * 1-5",
            zone: "Asia/Tokyo",
          }),
        ],
        { stopReason: "toolUse" },
      );
    f.fake.setResponses([
      request(),
      reply("Denied"),
      request(),
      reply("Approved"),
    ]);
    for (const verb of ["deny", "approve"]) {
      await f.input("Weekday planner");
      const work = f.control.step(signal);
      for (let i = 0; i < 150 && !pending(f.a).length; i++) await pause(20);
      assert.equal(f.a.db.prepare("SELECT * FROM schedules").get(), undefined);
      const ticket = pending(f.a)[0];
      assert.equal(ticket.tool, "schedule_briefing");
      await f.input(verb + ":" + ticket.id, 11, true);
      await work;
    }
    await f.input("/schedules");
    assert.match(f.out.at(-1)?.text ?? "", /Asia\/Tokyo/);
    const id = f.a.db.prepare("SELECT id FROM schedules").get()!.id;
    await f.input("/unschedule " + id);
    assert.equal(f.a.db.prepare("SELECT * FROM schedules").get(), undefined);
  },
);

test("progress previews are replaced by final output and failed edits fall back to a message", async (t) => {
  const f = await fixture(t);
  f.a.ask = async (_prompt, _request, options) => {
    options?.partial?.("Starting");
    options?.partial?.("Throttled");
    return "Final text";
  };
  await f.input("work");
  await f.control.step(signal);
  assert.equal(f.out.filter((x) => x.method === "editMessageText").length, 1);
  assert.equal(f.out.at(-1)?.text, "Starting …");
  await f.control.notify(signal);
  assert.equal(f.out.at(-1)?.text, "Final text");
  assert.equal(f.out.at(-1)?.message_id, 1);
  f.a.ask = async () => "Edit unavailable";
  await f.input("work again");
  await f.control.step(signal);
  await f.control.notify(signal);
  assert.equal(f.out.at(-1)?.method, "sendMessage");
  assert.equal(f.out.at(-1)?.text, "Edit unavailable");
});
