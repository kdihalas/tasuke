import { catalog } from "./catalog.ts";
import { fileURLToPath } from "node:url";
const files = catalog(),
  examples = catalog(
    fileURLToPath(new URL("../../skills/examples/", import.meta.url)),
  );
if (!files.length) throw Error("Empty skill catalog");
console.log(
  "Validated " +
    files.length +
    " built-in skills and " +
    examples.length +
    " examples",
);
