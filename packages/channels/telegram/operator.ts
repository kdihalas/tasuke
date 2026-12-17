import { setTimeout as sleep } from "node:timers/promises";
import type { DatabaseSync } from "node:sqlite";
import { pending, type Assistant } from "@tasuke/gateway/control.ts";

type Send = (text: string, signal: AbortSignal) => Promise<void>;
export function operator(
  db: DatabaseSync,
  a: Assistant,
  bot: string,
  user: string,
  send: Send,
) {
  db.exec(`CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,owner TEXT,prompt TEXT,answer TEXT);
 CREATE TABLE IF NOT EXISTS notified(owner TEXT,id TEXT,PRIMARY KEY(owner,id))`);
  const owner = bot + ":" + user;
  const noticed = (id: string) =>
    db.prepare("SELECT 1 FROM notified WHERE owner=? AND id=?").get(owner, id);
  const mark = (id: string) =>
    db.prepare("INSERT OR IGNORE INTO notified VALUES(?,?)").run(owner, id);
  async function command(text: string, update: number) {
    const [cmd, id] = text.split(/\s+/);
    if (cmd === "/ask") {
      const prompt = text.slice(4).trim();
      if (!prompt)
        return "Use /ask followed by a request for the primary assistant.";
      const key = "telegram-" + bot + "-" + user + "-" + update;
      db.prepare(
        "INSERT OR IGNORE INTO requests(id,owner,prompt) VALUES(?,?,?)",
      ).run(key, owner, prompt);
      return "Queued " + key;
    }
    if (cmd === "/tasks")
      return (
        a.db
          .prepare(
            "SELECT id,state,profile FROM jobs ORDER BY created DESC LIMIT 10",
          )
          .all()
          .map((j) => j.id + " · " + j.profile + " · " + j.state)
          .join("\n") || "No tasks."
      );
    if (cmd === "/result")
      return String(
        a.db.prepare("SELECT result FROM jobs WHERE id=?").get(id ?? "")
          ?.result || "No result available.",
      );
    if (cmd === "/approvals")
      return (
        pending(a)
          .map((r) => r.id + " " + r.tool + " " + r.args)
          .join("\n") || "No pending approvals."
      );
    if (!id) return "Provide an approval ID.";
    try {
      await a.decide(id, cmd === "/approve", "telegram:" + user);
      return "Decision recorded.";
    } catch {
      return "No matching pending approval.";
    }
  }
  async function step(signal: AbortSignal) {
    const row = db
      .prepare(
        "SELECT * FROM requests WHERE owner=? AND answer IS NULL ORDER BY rowid LIMIT 1",
      )
      .get(owner);
    if (!row) return;
    let answer: string;
    try {
      answer = await a.ask(String(row.prompt), String(row.id), { signal });
    } catch {
      signal.throwIfAborted();
      answer = "The assistant could not complete the request.";
    }
    db.prepare("UPDATE requests SET answer=? WHERE id=?").run(answer, row.id);
  }
  async function notify(signal: AbortSignal) {
    for (const item of pending(a)) {
      const id = String(item.id);
      if (noticed(id)) continue;
      await send(
        "Approval requested · " +
          id +
          "\n" +
          item.tool +
          " " +
          item.args +
          "\n/approve " +
          id +
          " or /deny " +
          id,
        signal,
      );
      mark(id);
    }
    for (const row of db
      .prepare(
        "SELECT id,answer FROM requests WHERE owner=? AND answer IS NOT NULL AND NOT EXISTS(SELECT 1 FROM notified WHERE owner=? AND notified.id=requests.id) LIMIT 5",
      )
      .all(owner, owner)) {
      await send(String(row.answer) || "No text returned.", signal);
      mark(String(row.id));
    }
  }
  async function loop(signal: AbortSignal, fn: typeof step) {
    while (!signal.aborted) {
      let ms = 1500;
      try {
        await fn(signal);
      } catch {
        ms = 15000;
      }
      await sleep(ms, undefined, { signal }).catch(() => {});
    }
  }
  return {
    command,
    step,
    notify,
    run: (signal: AbortSignal) =>
      Promise.all([loop(signal, step), loop(signal, notify)]),
  };
}
