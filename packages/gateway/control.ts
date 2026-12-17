import type { openAssistant } from "@tasuke/runtime/runtime.ts";
import { enqueue, schedule } from "@tasuke/scheduler/index.ts";
import { remember, recall } from "@tasuke/memory/index.ts";
import { draft, publish, revisions } from "@tasuke/skills/index.ts";
import { cleanup } from "@tasuke/sbx/index.ts";
import { enabled, field, identifier } from "@tasuke/config/index.ts";
import { profiles } from "@tasuke/agents/index.ts";
export type Assistant = Awaited<ReturnType<typeof openAssistant>>;
export function pending(a: Assistant) {
  a.db
    .prepare(
      "UPDATE approvals SET status='expired' WHERE expires<=? AND status='pending'",
    )
    .run(Date.now());
  return a.db
    .prepare("SELECT * FROM approvals WHERE status='pending' ORDER BY expires")
    .all();
}
export async function snapshot(a: Assistant, q = "") {
  const { db } = a;
  const all = (sql: string) => db.prepare(sql).all();
  return {
    approvals: pending(a),
    decisions: all(
      "SELECT * FROM approvals WHERE status!='pending' ORDER BY expires DESC LIMIT 25",
    ),
    messages: all("SELECT * FROM messages ORDER BY id DESC LIMIT 40").reverse(),
    jobs: all("SELECT * FROM jobs ORDER BY created DESC LIMIT 60"),
    schedules: all("SELECT * FROM schedules ORDER BY due"),
    memories: q
      ? recall(db, q)
      : all("SELECT * FROM memories ORDER BY id DESC LIMIT 100"),
    skills: revisions(db),
    sandboxes: all("SELECT * FROM sandboxes ORDER BY updated DESC LIMIT 40"),
    routes: all(
      "SELECT rowid AS id,created,latency_ms,json_extract(decision, '$.skill') AS skill,json_extract(decision,'$.specialist') AS specialist,json_extract(decision,'$.memory') AS memory FROM jev_routes ORDER BY rowid DESC LIMIT 20",
    ),
    events: await db.recent(),
    profiles,
    usage: all(
      "SELECT model,sum(input) as input,sum(output) as output,sum(cost) as cost FROM usage GROUP BY model",
    ),
    mcpServers: a.mcpNames.map((name) => ({ name })),
    integrations: {
      Telegram: !!process.env.TASUKE_TELEGRAM_TOKEN,
      Discord: !!process.env.TASUKE_DISCORD_TOKEN,
      Slack: !!process.env.TASUKE_SLACK_TOKEN,
      SBX: enabled("TASUKE_SBX"),
      MCP: a.mcpNames.length > 0,
    },
  };
}
export async function action(a: Assistant, b: Record<string, unknown>) {
  const { db } = a;
  const id = () => identifier(b.id);
  switch (b.type) {
    case "approve":
    case "deny":
      await a.decide(id(), b.type === "approve", "http");
      break;
    case "remember":
      remember(db, b.content, "operator");
      break;
    case "edit":
      if (
        !db
          .prepare(
            "UPDATE memories SET content=?, source='operator',created=? WHERE id=?",
          )
          .run(field(b.content, 2000), Date.now(), Number(id())).changes
      )
        throw new Error("Unknown memory");
      break;
    case "forget":
      db.prepare("DELETE FROM memories WHERE id=?").run(Number(id()));
      break;
    case "draft":
      draft(db, b.name, b.body, b.description);
      break;
    case "publish":
      publish(db, id(), Number(b.version));
      break;
    case "job":
      return enqueue(db, field(b.prompt), field(b.profile));
    case "schedule":
      return schedule(
        db,
        field(b.prompt),
        field(b.profile),
        field(b.pattern),
        field(b.zone),
      );
    case "unschedule":
      db.prepare("DELETE FROM schedules WHERE id=?").run(id());
      break;
    case "cancel": {
      const row = db
        .prepare(
          "UPDATE jobs SET state='cancelled',finished=? WHERE id=? AND state IN ('queued','running') RETURNING conversation",
        )
        .get(Date.now(), id());
      if (row?.conversation) await a.abort(Number(row.conversation));
      break;
    }
    case "abort":
      await a.abort();
      db.prepare(
        "UPDATE approvals SET status='cancelled' WHERE status='pending'",
      ).run();
      break;
    case "cleanup":
      await cleanup(db, id());
      break;
    default:
      throw new Error("Invalid action");
  }
  db.audit(String(b.type), String(b.id ?? "operator"));
  return "ok";
}
