---
name: calendar-coordination
description: "Find meeting slots across calendars, time zones and working hours."
metadata:
  category: Productivity
  version: "1.0.0"
---

# Calendar coordination

1. Collect required and optional participants, duration, date range, working hours and buffers. Use IANA zones and expand recurring conflicts.
2. Convert busy intervals to UTC, merge overlaps and subtract them from each participant's available windows. Treat unknown availability as unconfirmed.
3. Intersect free intervals, discard short slots and rank the rest by inconvenience. Check daylight-saving transitions on each candidate date.

## Verification and output

Return up to three slots with local dates and offsets for affected participants. Verify availability again before an authorized booking.
