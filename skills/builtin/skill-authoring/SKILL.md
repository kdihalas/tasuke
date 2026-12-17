---
name: skill-authoring
description: "Turn a verified repeated workflow into a reviewable SKILL.md draft."
metadata:
  category: Agent
  version: "1.0.0"
---

# Skill authoring

1. Identify the recurring trigger, successful steps, required inputs and a test that distinguished success from failure. Check existing skill names for overlap.
2. Choose a lowercase hyphenated name. Write YAML frontmatter with name and a specific routing description, followed by a procedure covering exceptions and verification. Remove private identifiers and transient values.
3. Test the draft against a positive example and a near miss. State what to do when tools are unavailable. Exclude credentials, executable installers and permission overrides.

## Verification and output

Use propose_skill when available. Distinguish a stored draft from an activated version. Require operator review before activation.

## Example draft

```markdown
---
name: reconcile-orders
description: "Compare a daily order export with settlement records and isolate mismatches."
metadata:
  category: Data
  version: "1.0.0"
---

# Reconcile orders

1. Confirm the settlement date, time zone, currency and treatment of refunds.
2. Check for duplicate order IDs before matching. Split repeated settlement lines by transaction ID.
3. Report unmatched IDs on each side and compare the totals per currency.
```

A request to reconcile two exports is a positive example. A request to issue a refund is outside the procedure.
