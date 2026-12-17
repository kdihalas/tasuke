import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
await build({
  entryPoints: ["apps/web/app.tsx"],
  bundle: true,
  minify: true,
  outdir: "apps/web/dist",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
await writeFile(
  "apps/web/dist/index.html",
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tasuke • Assistant</title><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script defer src="/app.js"></script></body></html>`,
);
