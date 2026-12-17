---
name: api-contract
description: "Specify an API with errors, pagination, idempotency and compatibility rules."
metadata:
  category: Engineering
  version: "1.0.0"
---

# API contract

1. Identify consumers, trust boundary, authentication, resource identity and allowed state transitions. Show one realistic request and success response.
2. Define validation failures, authorization errors, conflict semantics and retryability. Explain whether repeated keys with different payloads fail or return the original result.
3. For collections specify stable ordering, page boundaries and deleted records. For streams specify cancellation, replay and reconnect behavior.

## Verification and output

Provide a contract table and consumer tests for stale versions, duplicate submissions, interrupted calls and unauthorized reads.
