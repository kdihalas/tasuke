---
name: slo-burn
description: "Calculate SLO attainment and error-budget burn over multiple windows."
metadata:
  category: Reliability
  version: "1.0.0"
---

# SLO burn

1. Define eligible and bad events, objective as a fraction, measurement window and exclusions. Reject invalid objectives and flag zero eligible traffic as unknown.
2. Calculate error fraction as total bad divided by total eligible. Burn equals that fraction divided by one minus the objective. Aggregate counts before dividing.
3. Compare short and long windows using the same SLI. For a 99.9% target and 0.5% errors, burn is 5 times. Estimate exhaustion only with a stated traffic assumption.

## Verification and output

Show inputs, remaining event budget, burn and confidence. Verify whether both windows breach the team's configured alert policy.

## Worked example

For 2,000,000 eligible requests, a 99.9% objective permits 2,000 bad requests. If 1,250 have failed, 750 remain, or 37.5% of the original budget. In a separate one-hour window, 500 failures in 100,000 eligible requests give a burn of 5. Do not divide the remaining event budget by a dimensionless burn rate to estimate time. Estimate future bad events per hour, and model expiring events separately for rolling windows.
