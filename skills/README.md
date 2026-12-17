# Tasuke skills

Tasuke ships 72 procedures in 12 categories. Open **Skills** to filter by category, search by purpose and inspect a complete SKILL.md. Try asking the assistant to “Use slo-burn to calculate the remaining budget for 2,000,000 requests, 1,250 failures and a 99.9% objective.”

## Add a skill

Create a directory under `skills/builtin/` with a matching SKILL.md file. For a private procedure use the dashboard instead. Repository built-ins are visible to other conversations and to anyone who can access the repository.

```markdown
---
name: incident-timeline
description: "Reconstruct an incident timeline from logs and responder notes in different time zones."
metadata:
  category: Reliability
  version: "1.0.0"
---

# Incident timeline

1. Record source offsets and clock uncertainty.
2. Normalize events to UTC while retaining original timestamps.
3. Separate observed symptoms from hypotheses and proposed actions.

## Verification and output

Return an ordered table with a source for every event. Flag contradictory clocks.
```

The [Agent Skills specification](https://agentskills.io/specification) defines the portable fields. Tasuke requires a matching lowercase name up to 64 characters, with single hyphens between words, and a nonempty description up to 1,024 characters. The header must start on line one. Quote ambiguous YAML strings. Metadata is a string map. Tasuke uses category for browsing and version as a release label. Database revision numbers are separate.

Run `pnpm skills:check` and restart the daemon. Invalid bundled files fail validation. Examples are checked separately and never loaded. Plain Markdown entered in the dashboard gets a header from the name and optional description. When omitted, the first line supplies the description. Explicit frontmatter is validated and takes precedence.

## Discovery and privacy

- Tasuke supplies names and short descriptions to Pi. The list_skills tool filters on category, name and description. The read_skill tool loads one active procedure. Instructions cannot grant missing capabilities.
- The primary conversation can also use activated private skills. Other conversations can read shipped procedures only. Drafts and archived revisions stay out of model discovery. Activating a private replacement hides that name from non-owner conversations.
- The propose_skill tool requests approval to create a draft. Inspect its full text before activation. Select a prior revision to roll back. Never store credentials in a procedure.
- An upgrade recognizes the original review text, preserves custom revisions and adds previously unseen built-ins. Changed active built-ins receive a new revision when no local override or rollback takes precedence. Renaming a directory creates a new name. Removing a directory does not purge installed history.
- This loader supports Markdown instructions. Companion executables, permission requests, external installers and optional vendor-specific metadata do not grant new behavior. Some workflows require separately configured data sources, MCP tools or SBX.

## Catalog

### Planning

- [task-breakdown](builtin/task-breakdown/SKILL.md) — Turn a broad objective into independently verifiable milestones.
- [delegate-work](builtin/delegate-work/SKILL.md) — Assign independent subtasks to Tasuke worker profiles and reconcile their outputs.
- [decision-record](builtin/decision-record/SKILL.md) — Compare competing designs and write a decision record with reversal criteria.
- [project-handoff](builtin/project-handoff/SKILL.md) — Prepare a restartable handoff for an interrupted project or another agent.
- [weekly-review](builtin/weekly-review/SKILL.md) — Review the past week and choose next commitments from tasks and notes.
- [risk-register](builtin/risk-register/SKILL.md) — Prioritize delivery risks with owners, early warnings and mitigations.

### Research

- [research-brief](builtin/research-brief/SKILL.md) — Research an unfamiliar question and produce a concise sourced briefing.
- [fact-check](builtin/fact-check/SKILL.md) — Verify a disputed statement, quote, statistic or attribution.
- [document-digest](builtin/document-digest/SKILL.md) — Summarize a long report while preserving exceptions, dates and page references.
- [compare-options](builtin/compare-options/SKILL.md) — Build an evidence-backed comparison of products or services for a given use case.
- [release-monitor](builtin/release-monitor/SKILL.md) — Identify relevant upstream changes between two releases of a dependency.
- [source-map](builtin/source-map/SKILL.md) — Build a traceable source inventory for a multi-document investigation.

### Communication

- [inbox-triage](builtin/inbox-triage/SKILL.md) — Prioritize unread mail into urgent actions, decisions, waiting items and reference.
- [email-draft](builtin/email-draft/SKILL.md) — Draft a reply or new email suited to its audience and thread.
- [meeting-brief](builtin/meeting-brief/SKILL.md) — Prepare a decision-focused pre-read before a meeting.
- [meeting-notes](builtin/meeting-notes/SKILL.md) — Convert transcripts into decisions, action items and unresolved questions.
- [status-update](builtin/status-update/SKILL.md) — Write a stakeholder update from recent work, metrics and blockers.
- [translate-localize](builtin/translate-localize/SKILL.md) — Translate and localize a message while preserving tone and technical meaning.

### Productivity

- [daily-briefing](builtin/daily-briefing/SKILL.md) — Prepare a personal morning briefing from authorized calendar, mail and task data.
- [calendar-coordination](builtin/calendar-coordination/SKILL.md) — Find meeting slots across calendars, time zones and working hours.
- [schedule-builder](builtin/schedule-builder/SKILL.md) — Translate a recurring request into a validated Tasuke cron schedule.
- [travel-plan](builtin/travel-plan/SKILL.md) — Plan a realistic itinerary with transit, opening hours and fallback options.
- [file-organization](builtin/file-organization/SKILL.md) — Plan a safe reorganization or deduplication of a file collection.
- [knowledge-capture](builtin/knowledge-capture/SKILL.md) — Convert a conversation into a small set of durable, scoped memory candidates.

### Engineering

- [repo-orientation](builtin/repo-orientation/SKILL.md) — Map an unfamiliar codebase before estimating or changing it.
- [review](builtin/review/SKILL.md) — Review a code diff for regressions, broken contracts and missing tests.
- [bug-reproduction](builtin/bug-reproduction/SKILL.md) — Reduce an observed software bug to a reproducible failing case.
- [test-design](builtin/test-design/SKILL.md) — Design focused unit, integration and recovery tests around observable contracts.
- [api-contract](builtin/api-contract/SKILL.md) — Specify an API with errors, pagination, idempotency and compatibility rules.
- [refactor-plan](builtin/refactor-plan/SKILL.md) — Restructure code safely while preserving externally visible behavior.

### Delivery

- [ci-triage](builtin/ci-triage/SKILL.md) — Diagnose a failing CI pipeline from job logs, revision and runner metadata.
- [pull-request](builtin/pull-request/SKILL.md) — Prepare a focused pull request with scope, review guidance and evidence.
- [release-plan](builtin/release-plan/SKILL.md) — Plan a staged release with explicit health gates and rollback ownership.
- [changelog](builtin/changelog/SKILL.md) — Turn commits and merged work into user-facing release notes.
- [dependency-upgrade](builtin/dependency-upgrade/SKILL.md) — Upgrade a dependency with reproducible resolution and compatibility checks.
- [git-conflict](builtin/git-conflict/SKILL.md) — Resolve merge conflicts without discarding either branch's intent.

### Reliability

- [incident-triage](builtin/incident-triage/SKILL.md) — Triage an active outage and prioritize safe service restoration.
- [postmortem](builtin/postmortem/SKILL.md) — Write a blameless incident review from an event timeline and telemetry.
- [slo-burn](builtin/slo-burn/SKILL.md) — Calculate SLO attainment and error-budget burn over multiple windows.
- [observability-diagnosis](builtin/observability-diagnosis/SKILL.md) — Correlate metrics, logs and traces to isolate a slow or failing request path.
- [alert-tuning](builtin/alert-tuning/SKILL.md) — Reduce noisy alerts while preserving detection of actionable failures.
- [capacity-plan](builtin/capacity-plan/SKILL.md) — Estimate capacity headroom and failure tolerance under projected demand.

### Cloud

- [kubernetes-debug](builtin/kubernetes-debug/SKILL.md) — Diagnose unhealthy workloads, restarts or pending pods in Kubernetes.
- [gitops-reconciliation](builtin/gitops-reconciliation/SKILL.md) — Diagnose drift, stalled Flux reconciliation or an unhealthy Helm release.
- [cloud-cost-review](builtin/cloud-cost-review/SKILL.md) — Investigate a cloud bill increase and prioritize evidence-backed savings.
- [infrastructure-change](builtin/infrastructure-change/SKILL.md) — Review an infrastructure plan for replacements, blast radius and rollback gaps.
- [iam-review](builtin/iam-review/SKILL.md) — Review cloud access grants against actual workload requirements.
- [disaster-recovery](builtin/disaster-recovery/SKILL.md) — Plan a restore drill and verify recovery point and recovery time objectives.

### Data

- [sql-investigation](builtin/sql-investigation/SKILL.md) — Answer an analytical question using bounded read-only SQL and reconciled counts.
- [query-performance](builtin/query-performance/SKILL.md) — Explain a slow database query and design a controlled performance comparison.
- [schema-migration](builtin/schema-migration/SKILL.md) — Design an online database migration compatible with rolling deployments.
- [csv-cleanup](builtin/csv-cleanup/SKILL.md) — Clean a delimited dataset with a reversible transformation log.
- [metrics-analysis](builtin/metrics-analysis/SKILL.md) — Analyze a KPI change and separate real movement from measurement effects.
- [spreadsheet-audit](builtin/spreadsheet-audit/SKILL.md) — Audit a workbook for formula, range, unit and reconciliation errors.

### Agent

- [tool-selection](builtin/tool-selection/SKILL.md) — Choose a suitable tool or MCP operation for an unfamiliar task.
- [approval-review](builtin/approval-review/SKILL.md) — Assess a proposed tool call before requesting an operator decision.
- [sandbox-workflow](builtin/sandbox-workflow/SKILL.md) — Use an approved disposable SBX session for a reproducible coding task.
- [resume-interrupted](builtin/resume-interrupted/SKILL.md) — Recover an interrupted agent task without repeating an external action.
- [skill-authoring](builtin/skill-authoring/SKILL.md) — Turn a verified repeated workflow into a reviewable SKILL.md draft.
- [memory-maintenance](builtin/memory-maintenance/SKILL.md) — Correct stale or conflicting assistant memories and check retrieval.

### Writing

- [technical-guide](builtin/technical-guide/SKILL.md) — Write a task-oriented setup guide for a specific product or codebase.
- [runbook](builtin/runbook/SKILL.md) — Create an operational runbook for a known alert or recurring intervention.
- [proposal](builtin/proposal/SKILL.md) — Write a project proposal that supports an explicit funding or scope decision.
- [executive-summary](builtin/executive-summary/SKILL.md) — Condense technical material for a decision-maker with limited time.
- [presentation-outline](builtin/presentation-outline/SKILL.md) — Turn a brief or report into a presentation storyboard with evidence.
- [editorial-pass](builtin/editorial-pass/SKILL.md) — Edit a draft for clarity and consistency while preserving the author's intent.

### Automation

- [browser-workflow](builtin/browser-workflow/SKILL.md) — Complete a permitted browser task with checkpoints and confirmation of the final state.
- [web-search](builtin/web-search/SKILL.md) — Find a primary reference for a precise question using an available search service.
- [webhook-design](builtin/webhook-design/SKILL.md) — Design reliable webhook ingestion for incoming events and retries.
- [batch-processing](builtin/batch-processing/SKILL.md) — Process a large collection with bounded concurrency and resumable checkpoints.
- [notification-design](builtin/notification-design/SKILL.md) — Plan a useful recurring alert with deduplication, quiet hours and escalation.
- [workflow-validation](builtin/workflow-validation/SKILL.md) — Exercise an automation end to end with a harmless fixture and fault injection.
