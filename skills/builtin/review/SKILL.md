---
name: review
description: "Review a code diff for regressions, broken contracts and missing tests."
metadata:
  category: Engineering
  version: "1.0.0"
---

# Review

1. Identify base and head revisions, the intended behavior and the changed public interfaces. Read callers and tests alongside the diff.
2. Trace at least one success path and one failure path. Check authorization boundaries, null inputs, cancellation, retries, resource lifetime and migration compatibility.
3. For each suspected defect construct a reachable input or interleaving. Record expected and observed behavior and the smallest test that would reproduce it.

## Verification and output

Report concrete findings by severity with file, line, impact and reproduction. Separate speculative concerns. If clean, name what remains untested.
