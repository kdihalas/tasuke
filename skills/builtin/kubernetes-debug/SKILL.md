---
name: kubernetes-debug
description: "Diagnose unhealthy workloads, restarts or pending pods in Kubernetes."
metadata:
  category: Cloud
  version: "1.0.0"
---

# Kubernetes debug

1. Verify cluster context, namespace, workload generation and affected replicas before querying. Prefer read-only rollout status, pod events and previous container logs.
2. For Pending inspect scheduling constraints, requests and volumes. For CrashLoopBackOff compare exit reason, OOM events, configuration and last healthy revision.
3. For ready pods receiving no traffic, compare Service selectors, EndpointSlices, readiness gates, ports and network policy. Redact environment and secret values.

## Verification and output

Return the failing layer, supporting event or log evidence, and lowest-risk remediation. Recheck rollout availability and a user request after authorized changes.

## Read-only starting point

Run only with authorized access to the intended cluster. Substitute confirmed identifiers. Stop if the context does not match the request.

```sh
kubectl config current-context
kubectl --context "$CTX" -n "$NS" get deployment "$DEPLOYMENT" -o wide
kubectl --context "$CTX" -n "$NS" get pods -l "$SELECTOR" -o wide
kubectl --context "$CTX" -n "$NS" get events --field-selector "involvedObject.name=$POD" --sort-by=.lastTimestamp
```

If the scheduler reports insufficient CPU, compare requested resources with allocatable capacity and existing reservations. Low measured utilization alone cannot explain whether the pod fits. If the pod was scheduled but never became ready, follow the readiness probe and container state instead.
