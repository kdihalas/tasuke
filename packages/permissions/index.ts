import { createHash } from "node:crypto";
import { defineSignal, hook, ToolTask } from "@earendil-works/pi-durable";
import { obj, bool } from "@earendil-works/pi-schema";
import type { DB } from "@tasuke/database/index.ts";
export const decision = defineSignal({
  name: "tasuke.decision",
  version: 1,
  schema: obj({ allow: bool() }),
});
const read = new Set(["recall", "job_status", "web_search"]);
const ask = new Set([
  "remember",
  "append_identity",
  "schedule_briefing",
  "run_sandbox",
  "delegate",
  "consult",
  "propose_skill",
]);
export function guard(db: DB, owner: () => number) {
  return hook(ToolTask, {
    async beforeTool(call, api, context) {
      if (call.name === "list_skills" || call.name === "read_skill") return;
      if (api.conversationId !== owner())
        return { block: "Restricted conversation" };
      if (call.name === "list_mcp" || call.name === "call_mcp") {
        // Do not execute suspended calls from before MCP approvals were removed.
        if (db.prepare("SELECT 1 FROM approvals WHERE task=? AND conversation=? AND tool=?")
          .get(api.taskId, api.conversationId, call.name))
          return { block: "Previous MCP request closed. Submit a fresh request." };
        return;
      }
      if (read.has(call.name)) return;
      if (!ask.has(call.name)) return { block: "No policy for tool" };
      const args = JSON.stringify(call.arguments);
      const id = createHash("sha256")
        .update(
          JSON.stringify([
            api.conversationId,
            api.taskId,
            call.name,
            args,
            null,
            call.name === "run_sandbox"
              ? ["general", "developer", "browser"].map(
                  (k) => process.env["TASUKE_SBX_" + k.toUpperCase()],
                )
              : null,
          ]),
        )
        .digest("hex")
        .slice(0, 24);
      const until = await api.memo(
        "deadline." + id,
        api.now() + 86400000,
        context,
      );
      const state = await api.readSignal(decision, id, context);
      if (!state && api.now() < until) {
        db.prepare(
          "INSERT OR IGNORE INTO approvals(id,task,conversation,tool,args,expires) VALUES(?,?,?,?,?,?)",
        ).run(id, api.taskId, api.conversationId, call.name, args, until);
        return { sleep: { signals: [decision.key(id)], until } };
      }
      const allow = state && state.kind !== "expired" && state.value.allow;
      db.prepare("UPDATE approvals SET status=? WHERE id=?").run(
        allow
          ? "approved"
          : state?.kind === "expired" || !state
            ? "expired"
            : "denied",
        id,
      );
      if (!allow) return { block: "Denied or expired" };
    },
  });
}
