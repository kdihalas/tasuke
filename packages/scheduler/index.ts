import { Cron } from "croner";
import { randomUUID } from "node:crypto";
import { field } from "@tasuke/config/index.ts";
import { profile, profiles } from "@tasuke/agents/index.ts";
import type { DB } from "@tasuke/database/index.ts";
import type { openAssistant } from "../runtime/runtime.ts";
type Assistant = Awaited<ReturnType<typeof openAssistant>>;
export function enqueue(
  db: DB,
  prompt: string,
  role: string,
  id: string = randomUUID(),
  parent: string | null = null,
) {
  db.prepare(
    "INSERT OR IGNORE INTO jobs(id,profile,prompt,state,created,parent) VALUES(?,?,?,'queued',?,?)",
  ).run(id, profile(role), field(prompt, 16000), Date.now(), parent);
  return id;
}
function next(pattern: string, zone: string, now: number) {
  if (pattern.trim().split(/\s+/).length !== 5)
    throw new Error("Expected five cron fields");
  const date = new Cron(pattern, { timezone: zone, paused: true }).nextRun(
    new Date(now),
  );
  if (!date) throw new Error("No next run");
  return date.getTime();
}
export function schedule(
  db: DB,
  prompt: string,
  role: string,
  pattern: string,
  zone: string,
  now = Date.now(),
  id: string = randomUUID(),
) {
  db.prepare(
    "INSERT INTO schedules VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
  ).run(
    id,
    field(prompt),
    field(pattern, 100),
    field(zone, 80),
    next(pattern, zone, now),
    profile(role),
  );
  return id;
}
export function due(db: DB, now = Date.now()) {
  db.atomic(() => {
    for (const row of db
      .prepare("SELECT * FROM schedules WHERE due<=?")
      .all(now)) {
      const { pattern, zone, prompt, profile: role, id, due } = row;
      enqueue(db, String(prompt), String(role), id + "-" + due, String(id));
      db.prepare("UPDATE schedules SET due=? WHERE id=?").run(
        next(String(pattern), String(zone), now),
        id,
      );
    }
  });
}
export function workers(db: DB, assistant: Assistant) {
  const active = new Map<
    string,
    { stop: AbortController; done: Promise<void> }
  >();
  db.prepare("UPDATE jobs SET state='queued' WHERE state='running'").run();
  async function work(
    id: string,
    role: string,
    prompt: string,
    chat: number | null,
    signal: AbortSignal,
  ) {
    try {
      const conversationId =
        chat ?? (await assistant.createConversation(profiles[profile(role)]));
      if (
        !db
          .prepare(
            "UPDATE jobs SET conversation=? WHERE id=? AND state='running'",
          )
          .run(conversationId, id).changes
      )
        return;
      signal.throwIfAborted();
      const answer = await assistant.ask(prompt, "job-" + id, {
        conversationId,
        signal,
      });
      const completed = db
        .prepare(
          "UPDATE jobs SET state='done',result=?,finished=? WHERE id=? AND state='running'",
        )
        .run(answer, Date.now(), id);
      if (completed.changes) db.audit("job.done", id);
    } catch {
      db.prepare(
        "UPDATE jobs SET state=?,finished=? WHERE id=? AND state='running'",
      ).run(signal.aborted ? "queued" : "failed", Date.now(), id);
    } finally {
      active.delete(id);
    }
  }
  function tick() {
    due(db);
    for (const row of db
      .prepare(
        "SELECT * FROM jobs WHERE state='queued' ORDER BY created LIMIT ?",
      )
      .all(3 - active.size)) {
      const id = String(row.id);
      db.prepare("UPDATE jobs SET state='running' WHERE id=?").run(id);
      const stop = new AbortController();
      const done = work(
        id,
        String(row.profile),
        String(row.prompt),
        row.conversation as number | null,
        stop.signal,
      );
      active.set(id, { stop, done });
    }
  }
  const timer = setInterval(tick, 500);
  timer.unref();
  return {
    tick,
    async close() {
      clearInterval(timer);
      for (const a of active.values()) a.stop.abort();
      await Promise.allSettled([...active.values()].map((a) => a.done));
    },
  };
}
