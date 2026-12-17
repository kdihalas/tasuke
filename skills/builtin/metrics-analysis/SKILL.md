---
name: metrics-analysis
description: "Analyze a KPI change and separate real movement from measurement effects."
metadata:
  category: Data
  version: "1.0.0"
---

# Metrics analysis

1. Define the metric numerator, denominator, population and reporting cadence. Compare equal windows and account for seasonality and incomplete periods.
2. Quantify absolute and relative movement. If the baseline is zero, mark relative movement undefined. Break down by stable cohorts and compare their weights.
3. Check instrumentation releases, missing events, delayed ingestion and sample size. Recompute with fixed cohort proportions to test for mix shift.

## Verification and output

Report the observed change, competing explanations and a discriminating follow-up. Avoid causal language without an appropriate design.
