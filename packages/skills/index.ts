import type { DB } from "@tasuke/database/index.ts";
import { field, identifier } from "@tasuke/config/index.ts";
import { readFileSync } from "node:fs";
export function seed(db: DB) {
  db.prepare(
    "INSERT OR IGNORE INTO skills VALUES('review',1,?,'active',?)",
  ).run(
    readFileSync(
      new URL("../../skills/builtin/review/SKILL.md", import.meta.url),
      "utf8",
    ),
    Date.now(),
  );
}
export function draft(db: DB, name: unknown, body: unknown) {
  const key = identifier(name);
  db.prepare(
    "INSERT INTO skills SELECT ?,COALESCE(MAX(version),0)+1,?,'draft',? FROM skills WHERE name=?",
  ).run(key, field(body), Date.now(), key);
}
export function publish(db: DB, name: string, version: number) {
  db.atomic(() => {
    db.prepare(
      "UPDATE skills SET status='archived' WHERE name=? AND status='active'",
    ).run(name);
    if (
      !db
        .prepare("UPDATE skills SET status='active' WHERE name=? AND version=?")
        .run(name, version).changes
    )
      throw new Error("Unknown skill");
    db.audit("skill.activate", name + "@" + version);
  });
}
