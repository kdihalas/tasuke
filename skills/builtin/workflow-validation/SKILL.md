---
name: workflow-validation
description: "Exercise an automation end to end with a harmless fixture and fault injection."
metadata:
  category: Automation
  version: "1.0.0"
---

# Workflow validation

1. Trace input, durable admission, worker dispatch, external effect, acknowledgement and delivery. Record the correlation ID connecting each boundary.
2. Choose a disposable fixture and a simulated receiver. Capture a baseline success and verify the actual final state rather than a log line.
3. Interrupt before and after each durable checkpoint. Replay the same input ID, then a distinct input. Compare execution counts and stored outputs across restart.

## Verification and output

Return an evidence matrix of failures, expected behavior and observed behavior. Identify untested live boundaries and any duplicate-effect window.
