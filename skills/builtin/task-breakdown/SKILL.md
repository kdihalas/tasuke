---
name: task-breakdown
description: "Turn a broad objective into independently verifiable milestones."
metadata:
  category: Planning
  version: "1.0.0"
---

# Task breakdown

1. Write one sentence describing the observable outcome and list the constraints that could invalidate it.
2. Split along user-visible capabilities. Give each slice a dependency, a concrete artifact, and an acceptance test. Start with the thinnest complete path.
3. Draw the critical path and mark tasks that can run independently. Move unresolved decisions to the first step they actually block.

## Verification and output

Return the ordered slices and the first executable test. A list of components without a working path fails this check.
