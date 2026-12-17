import { operator } from "./operator.ts";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import type { openAssistant } from "@tasuke/runtime/runtime.ts";

type Assistant = Awaited<ReturnType<typeof openAssistant>>;
type Update = {
  update_id: number;
  message?: {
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
  return { token, bot: token.split(":")[0], users: new Set(ids.split(",")) };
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
  const admin = process.env.TASUKE_TELEGRAM_OPERATOR;
  const control =
    admin && users.has(admin)
      ? operator(db, assistant, bot, admin, async (text, signal) => {
          for (const part of splitReply(text))
            await call(
              "sendMessage",
              {
                chat_id: Number(admin),
                text: part,
                link_preview_options: { is_disabled: true },
              },
              signal,
            );
        })
      : undefined;
  const save = db.prepare(
    "INSERT OR REPLACE INTO cursor(bot,offset,part) VALUES(?,?,?)",
  );
  const state = () =>
    db.prepare("SELECT offset,part FROM cursor WHERE bot=?").get(bot) as
      | { offset: number; part: number }
      | undefined;

  async function handle(update: Update, signal: AbortSignal) {
    const msg = update.message;
    const user = String(msg?.from?.id);
    if (
      !msg?.text?.trim() ||
      msg.chat.type !== "private" ||
      !msg.from ||
      msg.from.is_bot ||
      msg.from.id !== msg.chat.id ||
      !users.has(user)
    )
      return;
    const text = msg.text.trim();
    let answer: string;
    if (/^\/(ask|tasks|result|approvals|approve|deny)(\s|$)/.test(text)) {
      if (user !== admin || !control) return;
      answer = await control.command(text, update.update_id);
    } else if (text === "/start" || text === "/help") {
      answer =
        "Tasuke 助け — Send a text message to ask a question. Use /new for a fresh conversation.";
    } else {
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
      await call(
        "sendMessage",
        {
          chat_id: msg.chat.id,
          text: parts[i],
          link_preview_options: { is_disabled: true },
        },
        signal,
      );
      save.run(bot, update.update_id, i + 1);
    }
  }

  async function poll(signal: AbortSignal) {
    let offset = state()?.offset ?? 0;
    const updates = (await call(
      "getUpdates",
      { offset, timeout: 25, allowed_updates: ["message"] },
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
