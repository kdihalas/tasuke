---
name: memory-maintenance
description: "Correct stale or conflicting assistant memories and check retrieval."
metadata:
  category: Agent
  version: "1.0.0"
---

# Memory maintenance

1. Identify the specific fact and its intended scope. Use recall for the current value and likely synonyms. Compare against the user's latest explicit correction.
2. Separate new information from a replacement. Preserve valid historical context only when needed. Never infer sensitive details or store credentials.
3. For a replacement use the operator's Memory edit control or explain the exact edit. For deletion use Forget. Do not create a second contradictory entry to simulate an edit.

## Verification and output

Search for the old and new values. Explain any remaining transcript copies and never claim deletion beyond the verified store.
