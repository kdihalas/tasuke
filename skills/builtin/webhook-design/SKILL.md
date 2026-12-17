---
name: webhook-design
description: "Design reliable webhook ingestion for incoming events and retries."
metadata:
  category: Automation
  version: "1.0.0"
---

# Webhook design

1. Document the provider, event types, delivery ID, signature scheme, retry policy and acknowledgement deadline from verified provider documentation.
2. Validate the signature against the untouched request body before parsing. Apply the provider's timestamp rules and enforce payload size limits. Keep secrets out of logs.
3. Persist an event keyed by provider and delivery ID before acknowledging. Process asynchronously with bounded retries. Handle out-of-order versions explicitly.

## Verification and output

Test duplicate delivery, invalid signature, downstream timeout and restart after persistence. Verify a repeated event produces one business effect.
