import { createInterface } from "node:readline/promises";
import { createModels } from "@earendil-works/pi-ai/models";
import { openaiCodexProvider } from "@earendil-works/pi-ai/providers/openai-codex";
import { loadConfig } from "@tasuke/config/file.ts";
import { codexCredentials } from "@tasuke/runtime/codex.ts";
import { dataHome, lockHome } from "@tasuke/runtime/local.ts";

loadConfig(process.env, "login");
if (!process.stdin.isTTY) throw Error("Run pnpm config:login in an interactive terminal");
const lock = lockHome(dataHome());
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const cancel = new AbortController();
terminal.on("SIGINT", () => cancel.abort());
try {
  const models = createModels({ credentials: await codexCredentials(dataHome()) });
  models.setProvider(openaiCodexProvider());
  await models.login("openai-codex", "oauth", {
    signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(10 * 60_000)]),
    notify(event) {
      if (event.type === "auth_url") console.log("Open this link to sign in:\n" + event.url);
    },
    prompt: (prompt) => prompt.type === "select"
      ? Promise.resolve("browser")
      : terminal.question("If the browser cannot connect back, paste the final URL here (not into chat): ", { signal: prompt.signal }),
  });
  console.log("Signed in to ChatGPT for Tasuke.");
} catch {
  console.error("ChatGPT sign-in did not complete. Run pnpm config:login again.");
  process.exitCode = 1;
} finally {
  terminal.close();
  lock.close();
}
