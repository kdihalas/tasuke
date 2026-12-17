---
name: capacity-plan
description: "Estimate capacity headroom and failure tolerance under projected demand."
metadata:
  category: Reliability
  version: "1.0.0"
---

# Capacity plan

1. Collect peak and typical traffic, service time, per-instance throughput at target latency and scaling delay. Keep units consistent.
2. Estimate baseline concurrency as arrival rate times mean service time. Divide peak load by measured sustainable capacity and round up. Account for utilization targets once.
3. Recalculate after losing the largest failure domain and during a rollout. Check downstream connection pools, quotas, queues and autoscaling lag.

## Verification and output

Report minimum capacity, headroom and the first binding constraint with a load-test plan. Label estimates extrapolated beyond measurements.
