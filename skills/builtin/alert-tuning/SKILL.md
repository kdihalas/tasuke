---
name: alert-tuning
description: "Reduce noisy alerts while preserving detection of actionable failures."
metadata:
  category: Reliability
  version: "1.0.0"
---

# Alert tuning

1. Review historical pages, duration, impact, acknowledgment and action taken. Group duplicate symptoms and identify the actual responder.
2. Classify each signal as immediate page, ticket or dashboard context. Define minimum traffic, sustained breach and recovery criteria.
3. Replay a proposed threshold against both known incidents and normal peaks. Check missed incidents, detection delay and expected page volume.

## Verification and output

Return a proposed rule, routing owner, runbook link and rollback criterion. Do not silently disable production alerts.
