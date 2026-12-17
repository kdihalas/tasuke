---
name: release-monitor
description: "Identify relevant upstream changes between two releases of a dependency."
metadata:
  category: Research
  version: "1.0.0"
---

# Release monitor

1. Resolve installed and target versions from a lockfile or supplied record. Check whether intermediate release notes are needed.
2. Read official release notes and migration guides. Group breaking changes, deprecations, default changes and fixes by affected feature.
3. Map each change to actual usage and propose one compatibility test. Check runtime requirements and transitive dependency constraints.

## Verification and output

Return a version-by-version upgrade checklist with rollback conditions. Distinguish newly announced behavior from changes already installed.
