---
name: incident
description: "Build a UTC incident timeline from a supplied log bundle and operator notes."
metadata:
  category: Reliability
  version: "1.0.0"
---

# Incident timeline

1. Record each source clock and offset. Convert to UTC while keeping the original timestamp. Mark unknown offsets instead of guessing.
2. Sort observations by event time. Distinguish customer reports, monitoring signals, deployment events, decisions and interventions.
3. For each turning point record evidence and confidence. Keep mitigation attempts separate from verified recovery.

## Verification and output

Use columns for UTC time, source, observation and interpretation. Check for negative durations and conflicting clocks. End with the next low-risk diagnostic and who can verify it.
