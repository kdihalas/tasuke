---
name: runbook
description: "Create an operational runbook for a known alert or recurring intervention."
metadata:
  category: Writing
  version: "1.0.0"
---

# Runbook

1. State the triggering condition, responder role, scope and expected customer impact. Identify prerequisites and read-only evidence sources.
2. Write a decision tree where each observation leads to one next check. Include expected healthy and unhealthy signals and time bounds.
3. Separate diagnostic steps from changes. For each mitigation specify who may authorize it, stop conditions, recovery checks and rollback steps.

## Verification and output

End with escalation criteria and the exact evidence to attach. Test the decision tree against one incident and one false alarm.
