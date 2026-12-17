import type { DB } from "@tasuke/database/index.ts";
import { field, identifier } from "@tasuke/config/index.ts";
import { catalog, formatSkill, parseSkill } from "./catalog.ts";
type Skill = ReturnType<typeof parseSkill>;
const originalReview =
  "Review a proposed change. Identify concrete regressions and missing tests. Rank findings by severity and give reproducible verification steps. Clearly mark unverified claims.";
function index(
  db: DB,
  skill: Omit<Skill, "body">,
  version: number,
  source: string,
) {
  db.prepare("INSERT INTO skill_index VALUES(?,?,?,?,?,?)").run(
    skill.name,
    version,
    skill.description,
    skill.category,
    skill.release,
    source,
  );
}
function insert(db: DB, skill: Skill, source: string, status: string) {
  const row = db
    .prepare(
      "INSERT INTO skills SELECT ?,COALESCE(MAX(version),0)+1,?,?,? FROM skills WHERE name=? RETURNING version",
    )
    .get(skill.name, skill.body, status, Date.now(), skill.name)!;
  index(db, skill, Number(row.version), source);
}
export function seed(db: DB) {
  const files = catalog();
  db.atomic(() => {
    // Preserve local revisions from before the frontmatter migration, even unconventional names.
    for (const row of db
      .prepare(
        "SELECT s.* FROM skills s LEFT JOIN skill_index i USING(name,version) WHERE i.name IS NULL",
      )
      .all()) {
      const name = String(row.name),
        version = Number(row.version),
        body = String(row.body);
      if (
        name === "review" &&
        version === 1 &&
        body.trim() === originalReview
      ) {
        const file = files.find((f) => f.name === name);
        if (file) {
          db.prepare("UPDATE skills SET body=? WHERE name=? AND version=?").run(
            file.body,
            name,
            version,
          );
          index(db, file, version, "builtin");
          continue;
        }
      }
      try {
        const doc = formatSkill(name, body.trim());
        if (doc.body !== body)
          db.prepare("UPDATE skills SET body=? WHERE name=? AND version=?").run(
            doc.body,
            name,
            version,
          );
        index(db, doc, version, "local");
      } catch {
        index(
          db,
          {
            name,
            description: "Legacy procedure",
            category: "Legacy",
            release: "legacy",
          },
          version,
          "local",
        );
      }
    }
    for (const file of files) {
      const previous = db
        .prepare(
          "SELECT s.version,s.body,s.status,i.source FROM skills s JOIN skill_index i USING(name,version) WHERE s.name=? ORDER BY s.version DESC LIMIT 1",
        )
        .get(file.name);
      if (!previous) insert(db, file, "builtin", "active");
      else if (
        previous.source === "builtin" &&
        previous.status === "active" &&
        previous.body !== file.body
      ) {
        db.prepare(
          "UPDATE skills SET status='archived' WHERE name=? AND status='active'",
        ).run(file.name);
        insert(db, file, "builtin", "active");
      }
    }
  });
}
export function draft(
  db: DB,
  name: unknown,
  body: unknown,
  description?: unknown,
) {
  const file = formatSkill(
    identifier(name),
    field(body, 24000),
    description ? field(description, 1024) : undefined,
  );
  db.atomic(() => insert(db, file, "local", "draft"));
}
export function publish(db: DB, name: string, version: number) {
  db.atomic(() => {
    const row = db
      .prepare("SELECT body FROM skills WHERE name=? AND version=?")
      .get(name, version);
    if (!row) throw new Error("Unknown skill");
    parseSkill(name, String(row.body));
    db.prepare(
      "UPDATE skills SET status='archived' WHERE name=? AND status='active'",
    ).run(name);
    db.prepare(
      "UPDATE skills SET status='active' WHERE name=? AND version=?",
    ).run(name, version);
    db.audit("skill.activate", name + "@" + version);
  });
}
export function revisions(db: DB) {
  return db
    .prepare(
      "SELECT s.name,s.version,s.status,s.created,i.description,i.category,i.release,i.source FROM skills s JOIN skill_index i USING(name,version) ORDER BY s.created DESC,s.name,s.version DESC",
    )
    .all();
}
export function available(db: DB, owner: boolean, query = "") {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  return db
    .prepare(
      "SELECT name,description,category FROM skills JOIN skill_index USING(name,version) WHERE status='active' AND (? OR source='builtin') ORDER BY category,name",
    )
    .all(Number(owner))
    .filter((r) => {
      const text = [r.name, r.category, r.description]
        .join(" ")
        .toLowerCase()
        .replaceAll("-", " ");
      return tokens.every((t) => text.includes(t.replaceAll("-", " ")));
    });
}
export function readSkill(db: DB, name: string, owner: boolean) {
  return db
    .prepare(
      "SELECT body FROM skills JOIN skill_index USING(name,version) WHERE name=? AND status='active' AND (? OR source='builtin')",
    )
    .get(name, Number(owner))?.body;
}
