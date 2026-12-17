---
name: spreadsheet-audit
description: "Audit a workbook for formula, range, unit and reconciliation errors."
metadata:
  category: Data
  version: "1.0.0"
---

# Spreadsheet audit

1. Map inputs, assumptions, calculations and outputs. Work on a copy and record sheet names, hidden ranges and external dependencies.
2. Compare adjacent formula patterns, mixed references, subtotal boundaries, rounding and hardcoded overrides. Inspect newly inserted rows outside totals.
3. Recompute key outputs independently and test zero, missing and extreme inputs. Distinguish stale cached values from recalculated results.

## Verification and output

Report sheet and cell references, expected formula or value, material impact and validation steps. Preserve unrelated formatting and formulas.
