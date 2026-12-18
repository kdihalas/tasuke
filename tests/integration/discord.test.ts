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
import { openAssistant } from "../assistant.ts";
import {
  discordConfig,
  discordGateway,
} from "../../packages/channels/discord/index.ts";
import { pending } from "../../packages/gateway/control.ts";

const signal = new AbortController().signal;
const owner = "1234567890123456789",
  guest = "1234567890123456790",
  bot = "1234567890123456791";
const config = discordConfig({
  TASUKE_DISCORD_USERS: owner + "," + guest,
  TASUKE_DISCORD_OPERATOR: owner,
});
type Gateway = ReturnType<typeof discordGateway>;
type Incoming = Parameters<Gateway["receive"]>[0];
type Click = Parameters<Gateway["click"]>[0];
type Payload = {
  content: string;
  components: { components: { custom_id: string }[] }[];
  allowedMentions: { parse: string[] };
};
async function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "dc-"));
  const fake = fauxProvider({ provider: "test", models: [{ id: "local" }] });
  const a = await openAssistant(join(home, "db"), fake.provider, {
    provider: "test",
    modelId: "local",
  });
  const sent: {
    user: string;
    message: string;
    edit: boolean;
    payload: Payload;
  }[] = [];
  let seq = 1334567890123456789n;
  const next = () => String(++seq);
  let reads = 0,
    acks = 0,
    clears = 0;
  const start = () =>
    discordGateway(
      join(home, "discord.sqlite"),
      a,
      bot,
      config,
      {
        async send(user, payload) {
          const message = next();
          sent.push({
            user,
            message,
            edit: false,
            payload,
          });
          return message;
        },
        async edit(user, message, payload) {
          sent.push({ user, message, edit: true, payload });
        },
        async attachment(user, message, id) {
          assert.equal(user, owner);
          assert.ok(message.startsWith("1334"));
          return id === "99"
            ? "https://example.org/attachments/1/99/private"
            : "https://cdn.discordapp.com/attachments/1/" +
                id +
                "/notes.txt?ex=123";
        },
      },
      async (url, init) => {
        if (String(url) === "https://api.openai.com/v1/audio/transcriptions") {
          assert.equal((init?.body as FormData).get("model"), "gpt-transcribe");
          return Response.json({ text: "Spoken question" });
        }
        reads++;
        if (String(url).includes("/33/")) return new Response("OggS");
        assert.equal(init?.redirect, "error");
        return new Response(
          String(url).includes("/22/")
            ? new Uint8Array([255, 216, 255, 217])
            : "only in attachment",
        );
      },
    );
  let g = start();
  t.after(async () => {
    await g.close();
    await a.close();
    rmSync(home, { recursive: true, force: true });
  });
  return {
    a,
    fake,
    sent,
    get control() {
      return g.control!;
    },
    get reads() {
      return reads;
    },
    get acks() {
      return acks;
    },
    get clears() {
      return clears;
    },
    async restart() {
      await g.close();
      g = start();
    },
    send(content: string, extra: Partial<Incoming> = {}) {
      return g.receive({
        id: next(),
        author: { id: owner, bot: false },
        privateDM: true,
        content,
        files: [],
        ...extra,
      });
    },
    click(customId: string, extra: Partial<Click> = {}) {
      return g.click({
        id: next(),
        customId,
        user: owner,
        privateDM: true,
        author: bot,
        bot: false,
        async ack() {
          acks++;
        },
        async clear() {
          clears++;
        },
        ...extra,
      });
    },
    async flush() {
      await g.control!.step(signal);
      await g.control!.notify(signal);
    },
  };
}
test("Discord requires an explicit allowlisted owner", () => {
  assert.throws(() =>
    discordConfig({
      TASUKE_DISCORD_USERS: guest,
      TASUKE_DISCORD_OPERATOR: owner,
    }),
  );
  assert.throws(() => discordConfig({ TASUKE_DISCORD_USERS: "*" }));
  assert.equal(discordConfig({ TASUKE_DISCORD_USERS: owner }).admin, undefined);
});
test("Discord separates guest and owner context, routes queued sessions across restart and preserves snowflakes", async (t) => {
  const f = await fixture(t);
  f.a.identity.save(
    "USER.md",
    "profile-marker",
    f.a.identity.read("USER.md").revision,
  );
  const seen: string[] = [];
  f.fake.setResponses(
    Array.from({ length: 4 }, () => (ctx) => {
      seen.push(JSON.stringify(ctx));
      return reply("ready");
    }),
  );
  await f.send("server", { privateDM: false });
  await f.send("bot", { author: { id: owner, bot: true } });
  await f.send("unknown", { author: { id: "33", bot: false } });
  await f.send("!tasks", { author: { id: guest, bot: false } });
  assert.equal(f.sent.length, 0);
  await f.send("guest chat", { author: { id: guest, bot: false } });
  await f.send("primary");
  const target = f.sent.at(-1)!.message;
  await f.send("!session study");
  await f.send("isolated");
  await f.restart();
  await f.send("!sessions");
  assert.match(f.sent.at(-1)!.payload.content, /Active · study/);
  await f.send("/main");
  await f.send("primary again");
  await f.flush();
  await f.flush();
  await f.flush();
  assert.deepEqual(
    seen.map((s) => s.includes("profile-marker")),
    [false, true, false, true],
  );
  assert.ok(
    f.sent.some(
      (m) => m.edit && m.message === target && m.payload.content === "ready",
    ),
  );
  assert.ok(f.sent.every((m) => m.payload.allowedMentions.parse.length === 0));
});
test("Discord owner can reset shared primary context without deleting history", async (t) => {
  const f = await fixture(t);
  f.a.identity.save("USER.md", "profile-marker", f.a.identity.read("USER.md").revision);
  const seen: string[] = [];
  f.fake.setResponses(Array.from({ length: 3 }, () => (ctx) => {
    seen.push(JSON.stringify(ctx));
    return reply("Ready");
  }));
  await f.a.ask("old-primary-marker", "before-reset");
  await f.send("queued-primary-marker");
  await f.send("!reset");
  assert.match(f.sent.at(-1)!.payload.content, /Wait for pending primary messages/);
  const count = f.sent.length;
  await f.send("!reset", { author: { id: guest, bot: false } });
  assert.equal(f.sent.length, count);
  await f.flush();
  assert.match(seen[1], /old-primary-marker/);

  await f.send("!session study");
  await f.send("!reset");
  assert.match(f.sent.at(-1)!.payload.content, /Back in primary.*Context reset/);
  await f.send("!sessions");
  assert.match(f.sent.at(-1)!.payload.content, /Active · primary/);
  await f.a.ask("new-primary-marker", "after-reset");
  assert.match(seen[2], /new-primary-marker/);
  assert.match(seen[2], /profile-marker/);
  assert.doesNotMatch(seen[2], /old-primary-marker|queued-primary-marker/);
  assert.equal(f.a.db.prepare("SELECT prompt FROM messages WHERE request=?").get("before-reset")?.prompt, "old-primary-marker");
});
test(
  "Discord approval buttons require an owner DM on a bot-authored card and settle once",
  { timeout: 10000 },
  async (t) => {
    const f = await fixture(t);
    f.fake.setResponses([
      reply([fauxToolCall("remember", { fact: "Prefer short replies" })], {
        stopReason: "toolUse",
      }),
      reply("OK"),
    ]);
    await f.send("Remember my preference");
    const running = f.control.step(signal);
    for (let i = 0; i < 150 && !pending(f.a).length; i++) await pause(20);
    await f.control.notify(signal);
    const buttons = f.sent.at(-1)!.payload.components[0].components;
    const approve = buttons[0].custom_id;
    assert.match(buttons[1].custom_id, /^tasuke:deny:/);
    await f.click(approve, { user: guest });
    await f.click(approve, { privateDM: false });
    await f.click(approve, { author: "fake" });
    await f.click("tasuke:unschedule:x");
    assert.equal(f.acks, 0);
    assert.equal(pending(f.a).length, 1);
    await f.click(approve);
    await running;
    assert.equal(f.clears, 1);
    assert.equal(
      f.a.db.prepare("SELECT actor FROM approvals").get()?.actor,
      "discord:" + owner,
    );
    await f.click(approve);
    assert.match(f.sent.at(-1)!.payload.content, /No matching/);
    assert.equal(f.a.db.prepare("SELECT count(*) n FROM memories").get()?.n, 1);
  },
);
test("Discord job buttons cancel and retrieve, scheduled output is opt-in and multipart", async (t) => {
  const f = await fixture(t);
  f.a.db.exec(
    "INSERT INTO jobs(id,profile,state) VALUES('job','planner','running')",
  );
  await f.control.notify(signal);
  await f.click(f.sent.at(-1)!.payload.components[0].components[0].custom_id);
  assert.equal(
    f.a.db.prepare("SELECT state FROM jobs").get()?.state,
    "cancelled",
  );
  await f.send("!briefings on");
  const result = "🙂".repeat(1200) + "@everyone";
  f.a.db
    .prepare(
      "INSERT INTO jobs(id,profile,state,parent,result,finished,created) VALUES('report','planner','done','schedule',?,?,?)",
    )
    .run(result, Date.now(), Date.now());
  await f.control.notify(signal);
  assert.match(f.sent.at(-1)!.payload.content, /@everyone/);
  const before = f.sent.length;
  await f.click(f.sent.at(-1)!.payload.components[0].components[0].custom_id);
  assert.equal(
    f.sent
      .slice(before)
      .map((x) => x.payload.content)
      .join(""),
    result,
  );
  assert.ok(f.sent.every((x) => x.payload.content.length <= 2000));
  await f.restart();
  await f.control.notify(signal);
  assert.equal(f.sent.length, before + 2);
});
test("Discord attachments use fresh bot DM references, reject foreign hosts and never run captions as commands", async (t) => {
  const f = await fixture(t);
  const seen: string[] = [];
  f.fake.setResponses(
    Array.from({ length: 2 }, () => (ctx) => {
      seen.push(JSON.stringify(ctx));
      return reply("OK");
    }),
  );
  const file = {
    id: "11",
    size: 20,
    name: "notes.txt",
    contentType: "text/plain",
  };
  await f.send("guest", { author: { id: guest, bot: false }, files: [file] });
  await f.send("!approve fake", { files: [file] });
  await f.send("photo", {
    files: [
      { ...file, id: "22", name: "photo.jpg", contentType: "image/jpeg" },
    ],
  });
  await f.send("link", { files: [{ ...file, id: "99" }] });
  await f.restart();
  await f.flush();
  await f.flush();
  await f.flush();
  assert.equal(f.reads, 2);
  assert.match(seen[0], /only in attachment/);
  assert.match(seen[0], /!approve fake/);
  assert.match(seen[1], /image\/jpeg/);
  assert.match(f.sent.at(-1)!.payload.content, /Could not read/);
});

test("Discord Ogg voice notes reach the model as transcribed input", async (t) => {
  const original = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "fake";
  t.after(() => {
    if (original === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = original;
  });
  const f = await fixture(t);
  let seen = "";
  f.fake.setResponses([
    (ctx) => {
      seen = JSON.stringify(ctx);
      return reply("OK");
    },
  ]);
  await f.send("", {
    files: [
      {
        id: "33",
        size: 4,
        name: "voice-message.ogg",
        contentType: "audio/ogg; codecs=opus",
      },
    ],
  });
  await f.flush();
  assert.match(seen, /Spoken question/);
});
