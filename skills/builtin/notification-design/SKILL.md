---
name: notification-design
description: "Plan a useful recurring alert with deduplication, quiet hours and escalation."
metadata:
  category: Automation
  version: "1.0.0"
---

# Notification design

1. Define the audience, trigger, delivery channel and time zone. Decide whether the action needs an immediate alert, digest or dashboard entry.
2. Give each incident a stable deduplication key. Track healthy, firing, acknowledged and recovered states. Choose a repeat interval and escalation threshold.
3. Simulate repeated events, recovery, receiver failure and a time-zone change. Keep secrets and customer data out of notifications.

## Verification and output

Return the trigger, routing policy and sample alert with action and link. Verify delivery only through an explicitly authorized test recipient.
