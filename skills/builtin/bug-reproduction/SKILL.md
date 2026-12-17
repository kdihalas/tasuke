---
name: bug-reproduction
description: "Reduce an observed software bug to a reproducible failing case."
metadata:
  category: Engineering
  version: "1.0.0"
---

# Bug reproduction

1. Capture exact versions, flags, seed, request and failure signature. Remove private data while checking the failure still occurs.
2. Reproduce in an isolated environment. Vary one input at a time and remove dependencies until the smallest case retains the same failure signature.
3. Run against a known-good control if available. For intermittent failures report attempts, failures and timing conditions. Avoid claiming a race from one timeout.

## Verification and output

Provide a minimal fixture, commands, expected output and failure evidence. Turn the reproducer into a regression test before proposing a fix.
