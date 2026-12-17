---
name: release-plan
description: "Plan a staged release with explicit health gates and rollback ownership."
metadata:
  category: Delivery
  version: "1.0.0"
---

# Release plan

1. Identify immutable artifact, target environments, migration order, operators and baseline signals. Record compatibility between old and new components.
2. Choose a first cohort and observation window tied to actual traffic. Set measurable stop conditions for errors, latency and saturation.
3. Document how to stop promotion, restore the prior version and verify recovery. Flag irreversible data transformations that need a separate recovery plan.

## Verification and output

Return a runbook with go or no-go checks and evidence fields. Never infer successful production rollout from a build job.
