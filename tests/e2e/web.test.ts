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
import { openAssistant } from "../assistant.ts";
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
    const oldEnv = process.env;
    process.env = {
      ...oldEnv,
      TASUKE_MCP_URL: "",
      TASUKE_MCP_SERVERS: JSON.stringify({
        issues: { url: "https://issues.example.org/mcp" },
        metrics: { url: "https://metrics.example.org/mcp" },
      }),
    };
    t.after(() => {
      process.env = oldEnv;
    });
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
      if (name === "Activity") {
        await page.getByText("Recent Jev decisions").waitFor();
        await page
          .getByText(/Memory lookup/)
          .first()
          .waitFor();
      }
      if (name === "Settings") {
        await page.getByText("issues", { exact: true }).waitFor();
        await page.getByText("metrics", { exact: true }).waitFor();
        await button("Edit USER.md").click();
        await page.getByLabel("USER.md").fill("Use metric units.");
        await button("Save USER.md").click();
        await page.getByText("Saved for the next model request.").waitFor();
        assert.equal(assistant.identity.prompt("USER.md"), "Use metric units.");
        await button("Edit SOUL.md").click();
        await page.getByLabel("SOUL.md").waitFor();
        assert.match(await page.getByLabel("SOUL.md").inputValue(), /Tasuke/);
      }
      if (name === "Skills") {
        await page.getByLabel("Skill category").selectOption("Cloud");
        await page.getByLabel("Search skills").fill("kubernetes-debug");
        await button("View SKILL.md").click();
        await page
          .locator("pre")
          .filter({ hasText: "name: kubernetes-debug" })
          .waitFor();
        await page.getByLabel("Skill category").selectOption("");
        await page.getByLabel("Search skills").fill("test-draft");
        await page
          .getByPlaceholder("Skill name, e.g. monthly-report")
          .fill("test-draft");
        await page
          .getByPlaceholder("When should Tasuke use this skill?")
          .fill("Inspect sample data");
        await page
          .getByPlaceholder("Markdown procedure")
          .fill("Compare row counts.");
        await button("Save draft").click();
        await button("View SKILL.md").click();
        await page
          .locator("pre")
          .filter({ hasText: "description: Inspect sample data" })
          .waitFor();
        await button("Activate version").click();
        await page.getByText("Custom · local · active · revision 1").waitFor();
      }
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
