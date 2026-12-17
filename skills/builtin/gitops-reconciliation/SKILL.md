---
name: gitops-reconciliation
description: "Diagnose drift, stalled Flux reconciliation or an unhealthy Helm release."
metadata:
  category: Cloud
  version: "1.0.0"
---

# GitOps reconciliation

1. Identify the owning GitRepository, Kustomization or HelmRelease, revision and cluster. Compare desired revision with fetched artifact and last applied revision.
2. Follow dependency readiness in order. Inspect source errors, render failures, validation, admission, health checks and ownership conflicts separately.
3. Render the exact revision with matching values in isolation. Compare normalized manifests against observed state without exposing Secrets.

## Verification and output

Recommend the smallest Git change and a reconciliation verification sequence. Never suspend controllers, force sync or patch live ownership as a diagnostic shortcut.

## Flux decision points

| Observation | Check next |
| --- | --- |
| Source revision is behind Git | Branch or tag selector, source authentication events and ref existence |
| Artifact is current, applied revision is old | Kustomization suspension, dependency readiness, build errors and admission events |
| Applied revision is current, readiness is false | Health check targets, rollout availability, hooks and timeouts |
| Repeated drift after a successful apply | Competing field managers and generated defaults |

A healthy GitRepository proves that an artifact exists. It does not establish that the desired workload reached the cluster.
