---
name: csv-cleanup
description: "Clean a delimited dataset with a reversible transformation log."
metadata:
  category: Data
  version: "1.0.0"
---

# CSV cleanup

1. Preserve the original file. Inspect encoding, delimiter, quoted newlines, header uniqueness and a representative sample before inferring types.
2. Keep identifiers and postal codes as text. Define missing values explicitly. Normalize dates only when locale is known. Quarantine ambiguous rows.
3. Choose an explicit deduplication key and survivor rule. For spreadsheet exports protect untrusted formula-like cells without silently altering source values.

## Verification and output

Return cleaned output, rejected rows and transformation summary. Reconcile original row counts with kept, duplicate and quarantined rows.
