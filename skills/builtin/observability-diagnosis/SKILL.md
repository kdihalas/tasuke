---
name: observability-diagnosis
description: "Correlate metrics, logs and traces to isolate a slow or failing request path."
metadata:
  category: Reliability
  version: "1.0.0"
---

# Observability diagnosis

1. Choose a failing request and a successful control with comparable endpoint, region and payload. Align timestamps, deployment revisions and trace IDs.
2. Start with throughput, errors and latency distributions. Follow the critical path through child spans, distinguishing parallel time from sequential waits.
3. Check trace sampling, missing telemetry, histogram boundaries and clock skew. Use structured logs to verify a suspected edge without exposing customer data.

## Verification and output

Return the bottleneck evidence, alternative explanation and next discriminating measurement. Clearly identify any instrumentation gaps.
