---
name: schedule-builder
description: "Translate a recurring request into a validated Tasuke cron schedule."
metadata:
  category: Productivity
  version: "1.0.0"
---

# Schedule builder

1. Extract cadence, time zone, destination and intended output. Clarify ambiguous expressions such as every other Friday or the last business day.
2. Use five fields in minute, hour, day, month, weekday order. For weekdays at 08:00 use 0 8 * * 1-5 with an explicit IANA zone. Identify rules a single expression cannot represent.
3. Check the next three occurrences including month boundaries and daylight changes. Write a self-contained prompt because scheduled workers have no owner tools or context.

## Verification and output

Return the expression, zone, profile and prompt for Schedules. Confirm a saved schedule or job ID before claiming it is active.

## Boundary cases

| Request | Interpretation |
| --- | --- |
| Every Monday at 09:30 Tokyo time | 30 9 * * 1 in Asia/Tokyo |
| Every 15 minutes | */15 * * * * on minute boundaries |
| Every 90 minutes | One minute-field step cannot express this interval |
| Every month on the 31st | Months without day 31 will be skipped |
| Every weekday except local holidays | Requires an additional holiday calendar |

A request for an inbox summary requires access to the inbox at execution time. Tasuke's isolated scheduled profile cannot inherit operator credentials simply by naming a skill in its prompt.
