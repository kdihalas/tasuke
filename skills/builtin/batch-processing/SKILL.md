---
name: batch-processing
description: "Process a large collection with bounded concurrency and resumable checkpoints."
metadata:
  category: Automation
  version: "1.0.0"
---

# Batch processing

1. Inventory the input collection and capture a stable snapshot or pagination cursor. Establish per-item IDs and a reproducible input ordering.
2. Run a small sample spanning typical and exceptional inputs. Choose concurrency from documented service limits. Stop when authorization or schema failures affect the whole batch.
3. Persist item status, attempts and output references. Retry transient failures with bounded backoff. Reconcile ambiguous external writes by idempotency key before resuming.

## Verification and output

Balance total input against succeeded, failed, skipped and pending items. Return a retry manifest containing only unresolved IDs and reasons.
