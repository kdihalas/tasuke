---
name: delegate-work
description: "Assign independent subtasks to Tasuke worker profiles and reconcile their outputs."
metadata:
  category: Planning
  version: "1.0.0"
---

# Delegate work

1. Separate research, implementation design, and adversarial review. Keep decisions and all external actions with the operator conversation.
2. Build a self-contained prompt per worker with relevant excerpts, one deliverable, and a falsifiable success condition. Strip credentials. Workers have no shared context or execution tools.
3. Use delegate only if available and authorized. Record job IDs. Read completed results via job_status. Stop polling when results are pending and provide the IDs.

## Verification and output

Resolve disagreements against primary evidence. Report which claims still need a real tool run. A developer job returning code does not establish that tests passed.
