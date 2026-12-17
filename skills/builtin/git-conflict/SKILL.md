---
name: git-conflict
description: "Resolve merge conflicts without discarding either branch's intent."
metadata:
  category: Delivery
  version: "1.0.0"
---

# Git conflict

1. Identify the operation in progress, base revision and local modifications. Preserve unrelated work and inspect the merge base plus both sides.
2. For each conflict explain both changes in behavior. Rebuild the combined logic from the invariant they must satisfy. Regenerate derived files from their sources.
3. Scan for markers, inspect the complete staged diff, and run affected tests for both branches. Check renames, deletions and mode changes explicitly.

## Verification and output

Return resolved files and unresolved semantic choices. Avoid rewriting history or completing a merge without authorization.
