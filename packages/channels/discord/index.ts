import { DatabaseSync } from "node:sqlite";
import {
  Client,
  GatewayIntentBits,
  Partials,
  ChannelType,
  Events,
  ButtonStyle,
  ComponentType,
  InteractionContextType,
} from "discord.js";
import type { Assistant } from "@tasuke/gateway/control.ts";
import { direct } from "@tasuke/gateway/channels.ts";
import { attachmentReader, type Media } from "@tasuke/gateway/media.ts";
import {
  operator,
  ownerHelp,
  splitReply,
  type Button,
} from "@tasuke/gateway/operator.ts";
import { secret } from "@tasuke/credentials/index.ts";

export function discordConfig(env: NodeJS.ProcessEnv) {
  const ids = env.TASUKE_DISCORD_USERS ?? "";
  const admin = env.TASUKE_DISCORD_OPERATOR;
  if (!/^[1-9]\d{0,19}(,[1-9]\d{0,19})*$/.test(ids))
    throw Error("Set TASUKE_DISCORD_USERS to comma-separated numeric IDs");
  const users = ids.split(",");
  if (admin && !users.includes(admin))
    throw Error("Discord operator must be an allowed user");
  return { users, admin };
}
type Attachment = {
  id: string;
  name: string;
  size: number;
  contentType: string | null;
};
type Incoming = {
  id: string;
  author: { id: string; bot: boolean };
  content: string;
  files: Attachment[];
  privateDM: boolean;
};
type Payload = {
  content: string;
  allowedMentions: { parse: never[] };
  components: ReturnType<typeof controls>;
};
type Transport = {
  send: (user: string, payload: Payload) => Promise<string>;
  edit: (user: string, id: string, payload: Payload) => Promise<void>;
  attachment: (user: string, message: string, id: string) => Promise<string>;
};
function controls(buttons: Button[]) {
  return buttons.length
    ? [
        {
          type: ComponentType.ActionRow as const,
          components: buttons.map(({ text, callback_data }) => ({
            type: ComponentType.Button as const,
            custom_id: "tasuke:" + callback_data,
            label: text,
            style: callback_data.startsWith("approve:")
              ? ButtonStyle.Success
              : callback_data.startsWith("result:")
                ? ButtonStyle.Primary
                : ButtonStyle.Danger,
          })),
        },
      ]
    : [];
}
function classify(msg: Incoming): Media {
  const f = msg.files[0];
  const file = {
    file_id: msg.id + ":" + f.id,
    file_size: f.size,
    file_name: f.name,
  };
  const kind = f.contentType?.split(";")[0];
  const caption = msg.content;
  if (kind === "audio/ogg" || /\.(ogg|oga)$/i.test(f.name))
    return { voice: file, caption };
  if (kind === "image/jpeg" || /\.jpe?g$/i.test(f.name))
    return { photo: [file], caption };
  return { document: file, caption };
}

export function discordGateway(
  path: string,
  a: Assistant,
  bot: string,
  config: ReturnType<typeof discordConfig>,
  io: Transport,
  http = fetch,
) {
  const { users, admin } = config;
  const db = new DatabaseSync(path);
  const stop = new AbortController();
  async function deliver(
    user: string,
    text: string,
    buttons: Button[] = [],
    edit?: string,
    signal = stop.signal,
  ) {
    let first: string | undefined;
    const approval = buttons.some((b) =>
      b.callback_data.startsWith("approve:"),
    );
    const parts = splitReply(
      approval ? text.replaceAll(String.fromCharCode(96), "\\u0060") : text,
      1900,
    );
    for (const [i, part] of parts.entries()) {
      signal.throwIfAborted();
      const payload = {
        content: approval ? "```\n" + part + "\n```" : part,
        allowedMentions: { parse: [] },
        components: controls(i === parts.length - 1 ? buttons : []),
      };
      if (i === 0 && edit) await io.edit(user, edit, payload);
      else {
        const id = await io.send(user, payload);
        first ??= id;
      }
    }
    return first;
  }
  const guest = direct(a, "discord", users, async (user, body) => {
    await deliver(user, body);
  });
  const control = admin
    ? operator(
        db,
        a,
        bot,
        admin,
        async (text, signal, buttons, edit) => {
          await deliver(admin, text, buttons, edit, signal);
        },
        attachmentReader(async (file, signal) => {
          const [message, id] = file.file_id.split(":");
          const url = new URL(await io.attachment(admin, message, id));
          signal.throwIfAborted();
          if (
            url.origin !== "https://cdn.discordapp.com" ||
            url.username ||
            url.password ||
            !/^\/attachments\/\d+\/\d+\//.test(url.pathname) ||
            url.pathname.split("/")[3] !== id
          )
            throw Error("Invalid attachment");
          return url.href;
        }, http),
        "discord",
      )
    : undefined;
  async function receive(msg: Incoming) {
    const user = msg.author.id;
    if (!msg.privateDM || msg.author.bot || !users.includes(user)) return;
    const text = msg.content.trim().replace(/^!(?=[a-z])/, "/");
    const owner = user === admin && control;
    if (msg.files.length) {
      if (!owner || msg.files.length !== 1) {
        await deliver(
          user,
          owner
            ? "Send one attachment per message."
            : "This chat supports text only.",
        );
        return;
      }
      const ack = owner.queue("", msg.id, classify(msg));
      const message = await deliver(user, ack);
      if (message) owner.track(msg.id, message);
      return;
    }
    if (!text) return;
    if (text === "/start" || text === "/help") {
      await deliver(
        user,
        owner
          ? ownerHelp +
              "\nUse ! instead of / for any command, for example !tasks."
          : "Send a text message. Use !new to start a fresh conversation.",
      );
      return;
    }
    if (!owner) {
      if (text === "/new" || !text.startsWith("/"))
        await guest(user, msg.id, text);
      return;
    }
    const answer = text.startsWith("/")
      ? await owner.command(text, msg.id)
      : owner.queue(text, msg.id);
    const message = await deliver(user, answer);
    if (message) owner.track(msg.id, message);
  }
  async function click(event: {
    user: string;
    bot: boolean;
    privateDM: boolean;
    author: string;
    id: string;
    customId: string;
    ack: () => Promise<unknown>;
    clear: () => Promise<unknown>;
  }) {
    if (
      !control ||
      event.bot ||
      event.user !== admin ||
      !event.privateDM ||
      event.author !== bot
    )
      return;
    const match =
      /^tasuke:(approve|deny|result|cancel):([a-zA-Z0-9_-]{1,64})$/.exec(
        event.customId,
      );
    if (!match) return;
    await event.ack();
    const [, verb, id] = match;
    const answer = await control.command("/" + verb + " " + id, event.id);
    if (verb !== "result") await event.clear().catch(() => {});
    await deliver(event.user, answer);
  }
  const pending = new Set<Promise<void>>();
  const queues = new Map<string, Promise<void>>();
  function run(task: () => Promise<void>, user?: string) {
    if (stop.signal.aborted) return Promise.resolve();
    const work = (user ? queues.get(user) : undefined) ?? Promise.resolve();
    const next = work
      .then(() => {
        if (!stop.signal.aborted) return task();
      })
      .catch(() => {
        a.db.audit("channel.failed", "discord");
      })
      .finally(() => {
        if (user && queues.get(user) === next) queues.delete(user);
        pending.delete(next);
      });
    pending.add(next);
    if (user) queues.set(user, next);
    return next;
  }
  let background: Promise<unknown> | undefined;
  return {
    control,
    receive: (msg: Incoming) => run(() => receive(msg), msg.author.id),
    click: (event: Parameters<typeof click>[0]) => run(() => click(event)),
    start() {
      background ??= control?.run(stop.signal);
    },
    async close() {
      stop.abort();
      await Promise.allSettled([...pending, background]);
      db.close();
    },
  };
}

export async function discord(a: Assistant, path: string) {
  const config = discordConfig(process.env);
  const client = new Client({
    intents: [GatewayIntentBits.DirectMessages],
    partials: [Partials.Channel],
    allowedMentions: { parse: [] },
  });
  const dm = (id: string) => client.users.createDM(id);
  let gateway: ReturnType<typeof discordGateway> | undefined;
  const started = new Promise<void>((resolve, reject) => {
    client.once(Events.ClientReady, (ready) => {
      try {
        gateway = discordGateway(path, a, ready.user.id, config, {
          async send(user, payload) {
            return (await client.users.send(user, payload)).id;
          },
          async edit(user, id, payload) {
            await (await dm(user)).messages.edit(id, payload);
          },
          async attachment(user, message, id) {
            const original = await (
              await dm(user)
            ).messages.fetch({ message, force: true });
            const file = original.attachments.get(id);
            if (!file || original.author.id !== user)
              throw Error("Attachment missing");
            return file.url;
          },
        });
        gateway.start();
        resolve();
      } catch (e) {
        reject(e);
      }
    });
  });
  client.on(Events.MessageCreate, (msg) => {
    if (
      msg.channel.type !== ChannelType.DM ||
      msg.author.bot ||
      !config.users.includes(msg.author.id)
    )
      return;
    void gateway?.receive({
      id: msg.id,
      author: msg.author,
      privateDM: true,
      content: msg.content,
      files: [...msg.attachments.values()],
    });
  });
  client.on(Events.InteractionCreate, (i) => {
    if (!i.isButton()) return;
    void gateway?.click({
      id: i.id,
      customId: i.customId,
      user: i.user.id,
      bot: i.user.bot,
      author: i.message.author.id,
      privateDM:
        !i.inGuild() &&
        (i.context === InteractionContextType.BotDM ||
          (i.context == null && i.channel?.type === ChannelType.DM)),
      ack: () => i.deferUpdate(),
      clear: () => i.editReply({ components: [] }),
    });
  });
  async function close() {
    await gateway?.close();
    await client.destroy();
  }
  try {
    await Promise.all([started, client.login(secret("TASUKE_DISCORD_TOKEN"))]);
  } catch (e) {
    await close();
    throw e;
  }
  return close;
}
