---
name: disaster-recovery
description: "Plan a restore drill and verify recovery point and recovery time objectives."
metadata:
  category: Cloud
  version: "1.0.0"
---

# Disaster recovery

1. Define critical data, dependency order, target recovery time and tolerated data loss. Locate backup timestamps, encryption access and configuration dependencies.
2. Use a separate recovery environment. Disable outbound integrations and scheduled writes before restoring. Keep the production source untouched.
3. Check integrity, referential consistency, representative reads, controlled writes and a complete workflow. Measure elapsed time and newest recovered business event.

## Verification and output

Compare actual outcomes with objectives and list failures, owners and remediation dates. Document cleanup without assuming failover approval.
