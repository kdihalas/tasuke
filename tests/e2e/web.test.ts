import { chromium } from "playwright-core";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {
  fauxProvider,
  fauxAssistantMessage as reply,
  fauxToolCall,
} from "@earendil-works/pi-ai/providers/faux";
import { openAssistant } from "../../packages/runtime/runtime.ts";
import { server } from "../../apps/server/server.ts";
const executablePath =
  process.env.CHROMIUM_PATH || "/usr/lib/chromium/chromium";
test(
  "browser signs in, streams, approves and opens all sections",
  { skip: !existsSync(executablePath), timeout: 45000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "tasuke-browser-"));
    const fake = fauxProvider({ provider: "test", models: [{ id: "test" }] });
    fake.setResponses([
      reply([fauxToolCall("remember", { fact: "Tokyo" })], {
        stopReason: "toolUse",
      }),
      reply("Saved successfully"),
    ]);
    const assistant = await openAssistant(join(dir, "test"), fake.provider, {
      provider: "test",
      modelId: "test",
    });
    const token = "b".repeat(40);
    const app = server(assistant, token);
    const url = await app.listen({ host: "127.0.0.1", port: 0 });
    t.after(async () => {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    });
    const browser = await chromium.launch({ executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(9000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await page.getByLabel("Daemon token").fill(token);
    await button("Connect").click();
    await page.getByPlaceholder("Message Tasuke…").fill("remember Tokyo");
    await button("Send ↑").click();
    await page.getByText(/Review pending/).click();
    await button("Approve once").click();
    await button("Chat").click();
    await page.getByText("Saved successfully").waitFor();
    await page.setViewportSize({ width: 390, height: 820 });
    for (const name of [
      "Memory",
      "Skills",
      "Settings",
      "Schedules",
      "Sandboxes",
      "Tasks",
      "Activity",
    ]) {
      await button(name).click();
      await page.getByRole("heading", { name, exact: true }).first().waitFor();
      if (name === "Memory")
        await page.getByText("Tokyo", { exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        390,
      );
    }
    assert.deepEqual(errors, []);
  },
);
