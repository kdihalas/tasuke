---
name: file-organization
description: "Plan a safe reorganization or deduplication of a file collection."
metadata:
  category: Productivity
  version: "1.0.0"
---

# File organization

1. Determine the allowed root, desired structure and whether this is a preview or an authorized change. Exclude symlink targets outside the root.
2. Build a manifest of paths, sizes and content hashes where available. Group exact duplicates by hash. Never infer identical content from names alone.
3. Simulate destination conflicts including case folding and Unicode normalization. Reserve unique destinations and a reverse mapping before moving anything.

## Verification and output

Return the preview or verify authorized moves against counts and hashes. Keep duplicate deletion separate from organization.
