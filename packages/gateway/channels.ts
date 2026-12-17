import type { Assistant } from "./control.ts";
export function direct(
  a: Assistant,
  channel: string,
  users: string[],
  send: (user: string, body: string) => Promise<void>,
) {
  const queues = new Map<string, Promise<void>>();
  return async (user: string, key: string, text: string) => {
    if (!users.includes(user) || !text.trim()) return;
    const identity = channel + ":" + user;
    const run = async () => {
      const old = a.db
        .prepare("SELECT conversation FROM routes WHERE identity=?")
        .get(identity);
      let conversationId = Number(old?.conversation);
      if (!old || text.trim() === "/new") {
        conversationId = await a.createConversation();
        a.db
          .prepare("INSERT OR REPLACE INTO routes VALUES(?,?)")
          .run(identity, conversationId);
      }
      const result =
        text.trim() === "/new"
          ? "Started a new conversation."
          : await a.ask(text, identity + ":" + key, { conversationId });
      for (const part of result.match(/[\s\S]{1,900}/gu) ?? [])
        if (part.trim()) await send(user, part);
    };
    const next = (queues.get(user) ?? Promise.resolve()).then(run).catch(() => {
      a.db.audit("channel.failed", channel);
    });
    queues.set(user, next);
    await next;
    if (queues.get(user) === next) queues.delete(user);
  };
}
