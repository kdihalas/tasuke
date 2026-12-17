---
name: incident-triage
description: "Triage an active outage and prioritize safe service restoration."
metadata:
  category: Reliability
  version: "1.0.0"
---

# Incident triage

1. Establish incident start in UTC, affected user journeys, regions, traffic volume and severity. Start an evidence log with timestamp, source and confidence.
2. Compare affected and healthy cohorts. Overlay deployments, dependency health and saturation with the first customer-visible signal. Keep conflicting hypotheses alive.
3. Choose a reversible mitigation with a named owner, blast radius, abort condition and success metric. Seek operational approval before changes.

## Verification and output

Return current impact, confirmed evidence, next diagnostic, mitigation option and next update time. Require recovery sustained over a meaningful interval.

## First update template

- As of [time UTC], [journey] is affected in [scope]. [Observed failures] out of [eligible attempts] failed over [interval].
- Confirmed evidence comes from [source]. The leading hypothesis is [cause]. [Observation] would disprove it.
- [Responder] is checking [signal]. The proposed mitigation is [action] with [rollback threshold].
- Next update is due at [time UTC], or earlier if impact changes.

If the denominator is unavailable, report the observed symptoms and counts without inventing a percentage.
