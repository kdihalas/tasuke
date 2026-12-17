---
name: ci-triage
description: "Diagnose a failing CI pipeline from job logs, revision and runner metadata."
metadata:
  category: Delivery
  version: "1.0.0"
---

# Ci triage

1. Match the failing job to its exact commit, runner image, dependency cache and matrix parameters. Identify the last comparable passing run.
2. Read the first causal error before cleanup noise. Classify provisioning, dependency resolution, compilation, test, packaging and publication failures separately.
3. Reproduce the failing command with the same versions. Compare a cold cache to warm cache only when cache corruption is plausible. Preserve failed artifacts before retries.

## Verification and output

Report the smallest fix and the exact job that must pass. A green rerun alone does not establish a root cause.
