import { createInterface } from "node:readline/promises";
import { pending, type Assistant } from "@tasuke/gateway/control.ts";
import { setTimeout as pause } from "node:timers/promises";
export async function promptApprovals(a: Assistant, signal: AbortSignal) {
  const rl = process.stdin.isTTY
    ? createInterface({ input: process.stdin, output: process.stderr })
    : null;
  try {
    while (!signal.aborted) {
      for (const row of pending(a)) {
        const id = String(row.id);
        if (signal.aborted) return;
        const choice = rl
          ? await rl.question(
              "Allow " + row.tool + " " + row.args + "? [y/N] ",
              { signal },
            )
          : "n";
        if (!rl)
          console.error(
            "Denied a tool request without an interactive terminal. Use the daemon for remote approvals.",
          );
        await a.decide(id, choice.toLowerCase() === "y", "cli");
      }
      await pause(300, undefined, { signal });
    }
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    rl?.close();
  }
}
