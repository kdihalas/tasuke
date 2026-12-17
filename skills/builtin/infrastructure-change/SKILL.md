---
name: infrastructure-change
description: "Review an infrastructure plan for replacements, blast radius and rollback gaps."
metadata:
  category: Cloud
  version: "1.0.0"
---

# Infrastructure change

1. Confirm account, region, environment, state source, provider versions and the exact plan revision. Treat generated plans as potentially sensitive.
2. Classify creates, updates, replacements and deletions. Trace dependency edges to shared networks, identities, stateful resources and critical DNS records.
3. Inspect drift, unknown computed values, concurrent writers and rollback feasibility. Require verified restore paths for stateful replacements.

## Verification and output

Return a risk-ranked review with blocking findings, staged rollout and post-change probes. Reviewing a plan never implies permission to apply it.
