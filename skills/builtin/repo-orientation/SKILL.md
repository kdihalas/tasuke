---
name: repo-orientation
description: "Map an unfamiliar codebase before estimating or changing it."
metadata:
  category: Engineering
  version: "1.0.0"
---

# Repo orientation

1. Read repository instructions, root manifests, lockfiles and CI configuration at the target revision. Note generated directories and boundaries between packages.
2. Trace one representative request from entrypoint through validation, business logic, persistence and response. Identify where errors propagate and how configuration enters.
3. Find the nearest working tests and run the smallest relevant baseline when permitted. Record exact commands, environment and any pre-existing failure.

## Verification and output

Return an annotated path map, extension points and verification commands. Distinguish inspected files from assumptions about runtime behavior.
