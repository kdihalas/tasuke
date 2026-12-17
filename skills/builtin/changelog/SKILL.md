---
name: changelog
description: "Turn commits and merged work into user-facing release notes."
metadata:
  category: Delivery
  version: "1.0.0"
---

# Changelog

1. Resolve the previous release and target tag. Enumerate merged changes in that range and remove reverted work and duplicate backports.
2. Group by user-visible functionality, fixes, behavior changes and deprecations. Link each material statement to its PR or commit.
3. For breaking changes include old behavior, new behavior and the minimum migration action. Exclude private issue details and unreleased features.

## Verification and output

Output a concise versioned changelog. Cross-check the release range and ensure no security-sensitive operational details leaked.
