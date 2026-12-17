---
name: test-design
description: "Design focused unit, integration and recovery tests around observable contracts."
metadata:
  category: Engineering
  version: "1.0.0"
---

# Test design

1. List the invariants and failure consequences for each entrypoint. Choose the cheapest layer that can observe the behavior faithfully.
2. Cover valid examples, invalid inputs, boundary values and already-completed retries. Inject faults immediately before and after a durable write or external effect.
3. Specify fixtures, clock control, test isolation and cleanup. Compare results after reopening state in a fresh process for recovery claims.

## Verification and output

Deliver a case matrix linking risk to assertion and layer. Demonstrate a failing control where possible and separate executed from proposed tests.
