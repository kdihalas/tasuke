---
name: dependency-upgrade
description: "Upgrade a dependency with reproducible resolution and compatibility checks."
metadata:
  category: Delivery
  version: "1.0.0"
---

# Dependency upgrade

1. Inspect direct and transitive usage, supported runtime range, package manager version and lockfile. Record the current passing baseline.
2. Read migration guidance for the target. Upgrade the smallest relevant dependency set and inspect the resulting dependency graph and peer changes.
3. Run a frozen installation in a clean directory, type checks, targeted integration tests and a representative startup path. Track any necessary configuration change.

## Verification and output

Report before and after versions, changed behavior and the exact rollback files. Flag unrelated lockfile churn.
