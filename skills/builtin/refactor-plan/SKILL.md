---
name: refactor-plan
description: "Restructure code safely while preserving externally visible behavior."
metadata:
  category: Engineering
  version: "1.0.0"
---

# Refactor plan

1. Draw the current dependency direction and identify the change pressure. Name behaviors that must remain stable, including errors and persistence formats.
2. Add characterization tests at the seam. Extract one responsibility at a time behind a small interface and migrate a single caller to validate it.
3. Compare old and new paths using the same fixtures. Check module cycles, startup cost and failure handling before migrating other callers.

## Verification and output

Return a sequence of independently revertible changes. Remove compatibility code only after verifying all consumers have moved.
