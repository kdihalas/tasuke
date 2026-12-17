import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";
import { desc } from "drizzle-orm";
const events = sqliteTable("events", {
  id: integer().primaryKey(),
  at: integer(),
  action: text(),
  subject: text(),
});
export function database(path: string) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  db.exec(
    readFileSync(new URL("../../migrations/001.sql", import.meta.url), "utf8"),
  );
  const orm = drizzle(async (sql, params, method) => {
    const stmt = db.prepare(sql);
    if (method === "run") {
      stmt.run(...params);
      return { rows: [] };
    }
    stmt.setReturnArrays(true);
    return { rows: stmt.all(...params) };
  });
  return Object.assign(db, {
    recent: () =>
      orm.select().from(events).orderBy(desc(events.id)).limit(80).all(),
    audit: (action: string, subject: string) =>
      db
        .prepare("INSERT INTO events(at,action,subject) VALUES(?,?,?)")
        .run(Date.now(), action, subject),
    atomic<T>(fn: () => T) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const out = fn();
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  });
}
export type DB = ReturnType<typeof database>;
