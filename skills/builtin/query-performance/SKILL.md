---
name: query-performance
description: "Explain a slow database query and design a controlled performance comparison."
metadata:
  category: Data
  version: "1.0.0"
---

# Query performance

1. Capture query shape with redacted parameters, dataset size, relevant indexes, baseline percentiles and concurrency. Separate queue and lock time from execution.
2. Inspect an existing plan or safe non-executing explain. Compare estimated and actual cardinality when available. Look for repeated nested work, spills and skew.
3. Propose one change at a time. Benchmark on representative isolated data with comparable cache conditions. Account for write amplification and index build impact.

## Verification and output

Report timing distribution, row equivalence, resource use and fallback. Never run an executing plan against a mutating statement by accident.
