import { mediaReader, type Media } from "./media.ts";
import { operator } from "./operator.ts";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import type { openAssistant } from "@tasuke/runtime/runtime.ts";

type Assistant = Awaited<ReturnType<typeof openAssistant>>;
type Update = {
  update_id: number;
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; is_bot: boolean };
    message?: { message_id: number; chat: { type: string; id: number } };
  };
  message?: Media & {
    message_id: number;
    from?: { id: number; is_bot: boolean };
    chat: { type: string; id: number };
    text?: string;
  };
};
export function telegramConfig(env: NodeJS.ProcessEnv) {
  const token = env.TASUKE_TELEGRAM_TOKEN;
  const ids = env.TASUKE_TELEGRAM_USERS;
  if (!token && !ids) return;
  if (
    !token ||
    !/^[1-9]\d*:[A-Za-z0-9_-]+$/.test(token) ||
    !ids ||
    !/^[1-9]\d*(,[1-9]\d*)*$/.test(ids)
  )
    throw new Error(
      "Telegram requires TASUKE_TELEGRAM_TOKEN and comma-separated numeric TASUKE_TELEGRAM_USERS",
    );
  if (
    env.TASUKE_TELEGRAM_OPERATOR &&
    !ids.split(",").includes(env.TASUKE_TELEGRAM_OPERATOR)
  )
    throw new Error("Telegram operator must be an allowed user");
  return {
    token,
    admin: env.TASUKE_TELEGRAM_OPERATOR,
    bot: token.split(":")[0],
    users: new Set(ids.split(",")),
  };
}
type Config = NonNullable<ReturnType<typeof telegramConfig>>;

class TelegramError extends Error {
  constructor(code: number, retry = 0) {
    super("Telegram API error " + code);
    this.code = code;
    this.delay = retry;
  }
  code: number;
  delay: number;
}

export function transport(token: string, http = fetch) {
  return async function call(
    method: string,
    body: object,
    signal: AbortSignal,
  ) {
    const response = await http(
      "https://api.telegram.org/bot" + token + "/" + method,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]),
        redirect: "error",
      },
    );
    const data = (await response.json()) as {
      ok: boolean;
      result: unknown;
      error_code?: number;
      parameters?: { retry_after?: number };
    };
    if (!response.ok || !data.ok)
      throw new TelegramError(
        data.error_code ?? response.status,
        data.parameters?.retry_after,
      );
    return data.result;
  };
}

export function splitReply(text: string) {
  const parts: string[] = [];
  let part = "";
  for (const char of text) {
    if (part.length + char.length > 4000) {
      parts.push(part);
      part = "";
    }
    part += char;
  }
  if (part) parts.push(part);
  return parts.filter((s) => s.trim());
}

// One serial consumer owns the cursor and the current multipart reply for this bot.
export function telegram(
  path: string,
  assistant: Assistant,
  config: Config,
  call = transport(config.token),
) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS chats(bot TEXT,user TEXT,conversation INTEGER NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(bot,user));
 CREATE TABLE IF NOT EXISTS cursor(bot TEXT PRIMARY KEY,offset INTEGER NOT NULL,part INTEGER NOT NULL);`);
  const { bot, users } = config;
  const admin = config.admin;
  const control =
    admin && users.has(admin)
      ? operator(
          db,
          assistant,
          bot,
          admin,
          async (text, signal, buttons, edit) => {
            const parts = splitReply(text);
            for (const [index, part] of parts.entries()) {
              const message_id = index === 0 ? edit : undefined;
              await call(
                message_id ? "editMessageText" : "sendMessage",
                {
                  chat_id: Number(admin),
                  message_id,
                  text: part,
                  reply_markup:
                    buttons?.length && index === parts.length - 1
                      ? { inline_keyboard: [buttons] }
                      : undefined,
                  link_preview_options: { is_disabled: true },
                },
                signal,
              );
            }
          },
          mediaReader(config.token, call),
        )
      : undefined;
  const save = db.prepare(
    "INSERT OR REPLACE INTO cursor(bot,offset,part) VALUES(?,?,?)",
  );
  const state = () =>
    db.prepare("SELECT offset,part FROM cursor WHERE bot=?").get(bot) as
      | { offset: number; part: number }
      | undefined;

  async function handle(update: Update, signal: AbortSignal) {
    const cb = update.callback_query;
    if (cb) {
      const msg = cb.message;
      if (
        !control ||
        cb.from.is_bot ||
        String(cb.from.id) !== admin ||
        msg?.chat.type !== "private" ||
        msg.chat.id !== cb.from.id
      )
        return;
      const match = /^(approve|deny|cancel|result):([a-zA-Z0-9_-]{1,57})$/.exec(
        cb.data ?? "",
      );
      if (!match) return;
      const [, verb, id] = match;
      const result = await control.command(
        "/" + verb + " " + id,
        update.update_id,
      );
      await call(
        "answerCallbackQuery",
        {
          callback_query_id: cb.id,
          text: verb === "result" ? "Opening result…" : result,
        },
        signal,
      ).catch(() => {});
      if (verb === "result") {
        for (const text of splitReply(result))
          await call(
            "sendMessage",
            {
              chat_id: cb.from.id,
              text,
              link_preview_options: { is_disabled: true },
            },
            signal,
          );
      } else {
        await call(
          "editMessageReplyMarkup",
          {
            chat_id: cb.from.id,
            message_id: msg.message_id,
            reply_markup: { inline_keyboard: [] },
          },
          signal,
        ).catch(() => {});
      }
      return;
    }
    const msg = update.message;
    const user = String(msg?.from?.id);
    if (
      !msg ||
      (!msg.text?.trim() && !msg.voice && !msg.photo && !msg.document) ||
      msg.chat.type !== "private" ||
      !msg.from ||
      msg.from.is_bot ||
      msg.from.id !== msg.chat.id ||
      !users.has(user)
    )
      return;
    const text = msg.text?.trim() ?? "";
    let answer: string;
    if (text === "/start" || text === "/help") {
      answer =
        user === admin && control
          ? "Tasuke 助け · Owner\nSend text, voice, a photo or a text file. Your default chat shares memory and tools with web and CLI.\n/main · return to primary\n/new · isolated chat\n/session name · open isolated chat\n/sessions · list chats\n/ask text · ask primary once\n/tasks · recent work\n/result ID · view result\n/cancel ID · stop job\n/approvals · pending actions\n/approve ID or /deny ID\n/schedules · list recurring jobs\n/unschedule ID · stop future runs\n/briefings on or off · scheduled results\n/consolidate · suggest a profile preference from saved facts"
          : "Tasuke 助け — Send a text message to ask a question. Use /new for a fresh conversation.";
    } else if (user === admin && control) {
      if (!text) {
        const { voice, photo, document, caption } = msg;
        answer = control.queue("", update.update_id, {
          voice,
          photo,
          document,
          caption,
        });
      } else
        answer = text.startsWith("/")
          ? await control.command(text, update.update_id)
          : control.queue(text, update.update_id);
    } else if (!text || (text.startsWith("/") && text !== "/new")) return;
    else {
      const existing = db
        .prepare(
          "SELECT conversation,created FROM chats WHERE bot=? AND user=?",
        )
        .get(bot, user);
      let conversationId = existing?.conversation as number | undefined;
      if (
        conversationId === undefined ||
        (text === "/new" && existing?.created !== update.update_id)
      ) {
        conversationId = await assistant.createConversation();
        db.prepare(
          "INSERT OR REPLACE INTO chats(bot,user,conversation,created) VALUES(?,?,?,?)",
        ).run(bot, user, conversationId, update.update_id);
      }
      if (text === "/new") answer = "Started a new conversation.";
      else {
        try {
          answer = await assistant.ask(
            text,
            "tg-" + bot + "-" + update.update_id,
            { conversationId, signal },
          );
        } catch (error) {
          if (signal.aborted) throw error;
          answer =
            "Tasuke could not answer. Please try again with a new message.";
        }
      }
    }
    const parts = splitReply(
      answer.trim() || "The assistant returned no text.",
    );
    const cursor = state();
    for (
      let i = cursor?.offset === update.update_id ? cursor.part : 0;
      i < parts.length;
      i++
    ) {
      const sent = await call(
        "sendMessage",
        {
          chat_id: msg.chat.id,
          text: parts[i],
          link_preview_options: { is_disabled: true },
        },
        signal,
      );
      const message = (sent as { message_id?: number } | undefined)?.message_id;
      if (message && user === admin) control?.track(update.update_id, message);
      save.run(bot, update.update_id, i + 1);
    }
  }

  async function poll(signal: AbortSignal) {
    let offset = state()?.offset ?? 0;
    const updates = (await call(
      "getUpdates",
      { offset, timeout: 25, allowed_updates: ["message", "callback_query"] },
      signal,
    )) as Update[];
    for (const update of updates) {
      signal.throwIfAborted();
      if (update.update_id < offset) continue;
      try {
        await handle(update, signal);
      } catch (error) {
        if (
          !(error instanceof TelegramError && [400, 403].includes(error.code))
        )
          throw error;
        console.warn("Telegram rejected a reply. Skipping this update.");
      }
      offset = update.update_id + 1;
      save.run(bot, offset, 0);
    }
  }
  return {
    poll,
    control,
    close: () => db.close(),
    async run(signal: AbortSignal) {
      const background = control?.run(signal);
      try {
        let backoff = 1;
        while (!signal.aborted) {
          try {
            await poll(signal);
            backoff = 1;
          } catch (error) {
            if (signal.aborted) return;
            const delay = Math.max(
              backoff,
              error instanceof TelegramError ? error.delay : 0,
            );
            console.warn(
              "Telegram polling failed, retrying in %d seconds",
              delay,
            );
            await sleep(delay * 1000, undefined, { signal }).catch(() => {});
            backoff = Math.min(backoff * 2, 60);
          }
        }
      } finally {
        await background;
      }
    },
  };
}
