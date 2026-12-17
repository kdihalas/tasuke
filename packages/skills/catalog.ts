import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { parseDocument, stringify } from "yaml";

export const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function checkName(name: string) {
  if (name.length > 64 || !validName.test(name))
    throw new Error("Use a lowercase skill name with single hyphens");
}
export function parseSkill(name: string, body: string) {
  checkName(name);
  if (body.length > 24000) throw new Error("Skill exceeds 24000 characters");
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n([\s\S]+)$/.exec(
    body,
  );
  if (!match || !match[2].trim())
    throw new Error("Expected YAML frontmatter and a procedure");
  const doc = parseDocument(match[1], { schema: "core", uniqueKeys: true });
  if (doc.errors.length || doc.warnings.length)
    throw new Error("Invalid skill YAML");
  const data = doc.toJS({ maxAliasCount: 0 });
  if (data?.name !== name)
    throw new Error("Skill name must match its directory");
  if (
    typeof data.description !== "string" ||
    !data.description.trim() ||
    data.description.length > 1024
  )
    throw new Error("Provide a routing description up to 1024 characters");
  const metadata = data.metadata ?? {};
  if (
    typeof metadata !== "object" ||
    Array.isArray(metadata) ||
    Object.values(metadata).some((value) => typeof value !== "string")
  )
    throw new Error("Metadata values must be strings");
  const category = metadata.category ?? "Custom";
  if (!/^[a-zA-Z0-9][a-zA-Z0-9 -]{0,47}$/.test(category))
    throw new Error("Invalid category");
  return {
    name,
    body,
    description: data.description.trim().replace(/\s+/g, " "),
    category,
    release: metadata.version ?? "local",
  };
}
export function formatSkill(name: string, body: string, description?: string) {
  if (body.startsWith("---")) return parseSkill(name, body);
  const summary =
    description?.trim() ||
    body
      .replace(/^#+\s*/, "")
      .split("\n")[0]
      .slice(0, 200);
  const header = stringify({
    name,
    description: summary,
    metadata: { category: "Custom" },
  });
  return parseSkill(name, "---\n" + header + "---\n\n" + body + "\n");
}
export function catalog(
  root = fileURLToPath(new URL("../../skills/builtin/", import.meta.url)),
) {
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map(({ name }) => {
      try {
        return parseSkill(
          name,
          readFileSync(join(root, name, "SKILL.md"), "utf8"),
        );
      } catch (e) {
        throw new Error("Invalid SKILL.md in " + name, { cause: e });
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
