---
name: iam-review
description: "Review cloud access grants against actual workload requirements."
metadata:
  category: Cloud
  version: "1.0.0"
---

# IAM review

1. List the principal, trust source, allowed operations, resource scope, conditions and lifetime. Separate human access from workload identity.
2. Resolve inherited permissions, explicit denies, boundaries and cross-account assumptions from supplied policy evidence. Flag inaccessible policy layers.
3. Map each grant to an observed need. Recommend the narrowest viable action, resource and condition set. Preserve an audited recovery route.

## Verification and output

Return proposed differences and positive and negative authorization tests. Avoid applying changes or exposing key material.
