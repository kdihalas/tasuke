---
name: postmortem
description: "Write a blameless incident review from an event timeline and telemetry."
metadata:
  category: Reliability
  version: "1.0.0"
---

# Postmortem

1. Normalize timestamps to UTC and separate detection, acknowledgment, mitigation and confirmed recovery. Mark gaps and conflicting clocks.
2. Quantify affected requests or users against the correct denominator. Trace the trigger, propagation mechanism and missing safeguards using evidence.
3. Explain what delayed detection or recovery. Propose prevention, detection and mitigation actions with owner, due date and testable completion condition.

## Verification and output

Publish a draft with impact, timeline, contributing factors, lessons and actions. Avoid single-cause certainty where evidence is incomplete.
