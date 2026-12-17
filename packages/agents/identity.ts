import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const files = ["SOUL.md", "USER.md"] as const;
export type IdentityFile = (typeof files)[number];
function valid(text: unknown): asserts text is string {
  if (
    typeof text !== "string" ||
    Buffer.byteLength(text) > 16384 ||
    text.includes("\0")
  )
    throw Error("Expected Markdown up to 16 KiB");
}
export function identityStore(home: string) {
  function path(file: IdentityFile) {
    if (!files.includes(file)) throw Error("Unknown identity file");
    const canonical = join(home, file);
    const lower = join(home, file.toLowerCase());
    return !existsSync(canonical) && existsSync(lower) ? lower : canonical;
  }
  for (const file of files) {
    const target = path(file);
    if (!existsSync(target)) {
      const template = readFileSync(
        new URL("./templates/" + file, import.meta.url),
      );
      writeFileSync(target, template, { flag: "wx", mode: 0o600 });
    }
  }
  function read(file: IdentityFile) {
    const fd = openSync(
      path(file),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stats = fstatSync(fd);
      if (!stats.isFile() || stats.size > 16384)
        throw Error("Expected regular Markdown file up to 16 KiB");
      const text = readFileSync(fd, "utf8");
      valid(text);
      return {
        text,
        revision: createHash("sha256").update(text).digest("hex"),
      };
    } finally {
      closeSync(fd);
    }
  }
  function save(file: IdentityFile, text: unknown, revision: unknown) {
    valid(text);
    if (read(file).revision !== revision) return false;
    const target = path(file);
    const temp = target + "." + randomUUID() + ".tmp";
    try {
      writeFileSync(temp, text, { flag: "wx", mode: 0o600 });
      renameSync(temp, target);
    } finally {
      rmSync(temp, { force: true });
    }
    return read(file);
  }
  function prompt(file: IdentityFile) {
    return read(file)
      .text.replace(/<!--[\s\S]*?-->/g, "")
      .trim();
  }
  return { read, save, prompt };
}
export type Identity = ReturnType<typeof identityStore>;
