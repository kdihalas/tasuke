---
name: resume-interrupted
description: "Recover an interrupted agent task without repeating an external action."
metadata:
  category: Agent
  version: "1.0.0"
---

# Resume interrupted

1. Find the original request ID, conversation, latest committed entry and any operation identifiers. Separate lost client connectivity from lost execution.
2. Reconnect using the original submission when available. For an uncertain external write, inspect the destination by stable key before considering a retry.
3. If the effect is confirmed, reuse its result. If absent, verify that a retry is authorized and idempotent. If unknown, surface the uncertainty before another write.

## Verification and output

Return the recovered state, evidence for each effect and remaining work. A missing local response alone never proves remote failure.
