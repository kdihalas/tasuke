---
name: technical-guide
description: "Write a task-oriented setup guide for a specific product or codebase."
metadata:
  category: Writing
  version: "1.0.0"
---

# Technical guide

1. Define the reader, supported versions, starting state and observable finish. Inspect actual commands, flags, paths and configuration examples.
2. Order steps by prerequisites. Pair each command with an expected signal and a recovery hint. Use placeholders for secrets and distinguish client from server terminals.
3. Walk through the instructions in a fresh environment where possible. Check working directories, path quoting, platform assumptions and cleanup.

## Verification and output

Return a copyable quick start followed by verification and troubleshooting. Label any commands that could not be tested.
