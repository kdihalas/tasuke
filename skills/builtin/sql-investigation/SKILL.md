---
name: sql-investigation
description: "Answer an analytical question using bounded read-only SQL and reconciled counts."
metadata:
  category: Data
  version: "1.0.0"
---

# SQL investigation

1. Define the business event, row grain, date boundaries, time zone, null handling and required dimensions. Inspect available schema and keys.
2. Start with a filtered count and a small projection. Verify join cardinalities using distinct keys on both sides before aggregating.
3. Compare row counts and totals before and after joins. Inspect missing keys, duplicate records, late arrivals and empty windows. Avoid unbounded scans and writes.

## Verification and output

Return the query, scope, result and checks. Distinguish executed results from SQL prepared for later use.
