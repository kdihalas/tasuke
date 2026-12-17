---
name: sandbox-workflow
description: "Use an approved disposable SBX session for a reproducible coding task."
metadata:
  category: Agent
  version: "1.0.0"
---

# Sandbox workflow

1. Check run_sandbox availability and choose general, developer or browser. Confirm the base has the required runtime. No host checkout or retained workspace is implied.
2. Prepare one bounded command that creates a fresh directory, acquires authorized public inputs, checks the revision and performs the task. Do not embed secrets or mount host paths.
3. Run the smallest relevant test and collect exit status, concise diagnostics and a bounded patch in the same invocation. Put the summary last because long output is truncated.

## Verification and output

Review output for failed steps and missing evidence. Report the patch as proposed unless it was applied separately. Check cleanup status after interruptions.
