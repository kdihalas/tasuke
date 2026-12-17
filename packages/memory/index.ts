import type { DB } from "@tasuke/database/index.ts";
import { field } from "@tasuke/config/index.ts";
export function remember(db: DB, value: unknown, source: string) {
  const content = field(value, 2000);
  db.prepare(
    "INSERT OR IGNORE INTO memories(content,source,created) VALUES(?,?,?)",
  ).run(content, source, Date.now());
}
export function recall(db: DB, query: string) {
  const terms = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 16);
  if (!terms) return [];
  return db
    .prepare(
      "SELECT m.* FROM recall r JOIN memories m ON m.id=r.rowid WHERE recall MATCH ? ORDER BY rank LIMIT 10",
    )
    .all(terms.map((t) => '"' + t + '"').join(" OR "));
}
