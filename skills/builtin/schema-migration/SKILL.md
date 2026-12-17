---
name: schema-migration
description: "Design an online database migration compatible with rolling deployments."
metadata:
  category: Data
  version: "1.0.0"
---

# Schema migration

1. Inventory readers, writers, existing constraints and maximum acceptable lock time. Estimate backfill volume and identify affected replicas.
2. Use expand, backfill, switch and contract phases. Keep old and new application versions compatible during overlap. Define bounded batches with a durable cursor.
3. Monitor lock waits, replication lag, invalid rows and old versus new read parity. Verify safe restart after an interrupted batch.

## Verification and output

Return phase gates, rollback boundaries and a separate destructive cleanup window. Delay contraction until all old consumers are retired.
