---
name: pull-request
description: "Prepare a focused pull request with scope, review guidance and evidence."
metadata:
  category: Delivery
  version: "1.0.0"
---

# Pull request

1. Check branch, upstream target, complete diff and untracked files. Exclude unrelated edits, generated secrets and local state.
2. Group changes by user impact. Identify reviewer-sensitive files, schema changes, rollout dependencies and compatibility risks.
3. Run relevant checks when possible. Record command, result, skipped cases and reason. Verify the final diff after formatting.

## Verification and output

Produce a title, rationale, change summary, test evidence and rollback note. Only create the remote PR when requested and confirm its URL.
