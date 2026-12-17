# Tasuke 助け

Tasuke is a self-hosted personal assistant built with TypeScript and Pi Durable. One process owns the journal. The CLI, web dashboard and optional messaging adapters connect to that process. An operator can review actions before they run, inspect saved facts, activate skill revisions and schedule background work.

## Skill library

Browse the [72 built-in skills](skills/README.md) across planning, research, communication, productivity, engineering, delivery, reliability, cloud, data, agent operation, writing and automation. All ship with YAML frontmatter and verification steps. The dashboard supports category filters, full document previews and revision activation. Run `pnpm skills:check` to validate the built-ins and examples.

## Start locally

Use Node.js 24.12 or newer and pnpm 11.25.0. Provide OPENAI_API_KEY in the daemon environment through a secret manager. Model requests can incur charges. The tests use an offline provider.

```sh
pnpm install --frozen-lockfile
pnpm build
export TASUKE_TOKEN="$(openssl rand -hex 32)"
pnpm daemon
```

Keep the generated token in your secret manager. Open [the dashboard](http://127.0.0.1:4381) and enter the token. The web shell is public on the loopback listener. All data, control and health routes require a Bearer token. The browser keeps it in memory until reload. Every holder has operator access. Keep the daemon off the public internet.

1. In Chat, ask Tasuke to use the remember tool to save a preference. Review the exact proposal under Approvals. Approve once, then search Memory for the fact.
2. In Tasks, select reviewer and paste a change for review. Inspect its output in Tasks. Jobs use the shared personality, selected role and supplied prompt.
3. In Skills, add a named Markdown procedure, inspect the draft and activate it. Ask Tasuke to load the skill by name. Activating an older version rolls back.
4. In Schedules, enter a five-field cron expression such as `0 8 * * 1-5` and a time zone such as `Asia/Tokyo`. Completed runs appear under Tasks.

### Identity

On startup Tasuke creates missing identity files in `~/.tasuke` (or `TASUKE_HOME`). Existing lowercase `soul.md` and `user.md` work when the uppercase names are absent. Edit them on disk or in **Settings → Identity**. Changes take effect on the next model request. Each file supports up to 16 KiB of Markdown.

- [SOUL.md](packages/agents/templates/SOUL.md) defines the voice and judgment shared by the primary assistant, channel conversations and specialists. Keep personal information out of it.
- [USER.md](packages/agents/templates/USER.md) starts blank apart from comments. Replace them with plain text such as “Start with a recommendation and show the tradeoffs in a table.” The primary conversation includes this profile on every request, including operator `/ask`. Ordinary channel chats and specialists do not load it. Review briefs for sensitive details before approving them.

The files are stored locally in plain text. Anyone with the operator token can read and edit both. The model provider receives the applicable content and replies may repeat it. Keep secrets out of both files. Neither file grants permissions. Saving or forgetting a fact in SQLite memory leaves these documents unchanged.

### CLI

With the daemon running, set the same TASUKE_TOKEN on the client. To access a remote host, first forward its loopback port using `ssh -NT -L 127.0.0.1:4381:127.0.0.1:4381 user@host`.

```sh
export TASUKE_URL=http://127.0.0.1:4381
pnpm start "Summarize what you remember about my project."
```

Without TASUKE_URL, the CLI opens the local journal itself and requires OPENAI_API_KEY. Stop the daemon first. A local interactive terminal prompts for approval. Noninteractive local execution denies gated actions. Scheduled and delegated jobs run when the daemon is active. With the remote CLI, approve in the dashboard or via the designated Telegram operator.

On disconnect retry the same prompt with the printed ID in TASUKE_REQUEST_ID. The original submission wins even if the prompt changes. After a crash restart with the same data directory. Retried provider calls can incur additional charges.

## Architecture

```mermaid
flowchart TD
  Web[React dashboard] --> API[Fastify gateway]
  CLI[Remote CLI] --> API
  API --> Pi[Pi Durable]
  Channels[Telegram, Slack, Discord] --> Pi
  Pi --> Journal[(Pi journal)]
  Pi --> Policy[Tool policy]
  Policy --> Services[Memory, skills, delegation]
  Policy --> Execution[Docker SBX and MCP]
  Services --> DB[(Application SQLite)]
  DB --> Workers[Scheduler and workers]
  Workers --> Pi
```

| Location | Responsibility |
| --- | --- |
| apps/server, apps/web, apps/cli | Daemon, React dashboard, terminal client |
| packages/runtime, agents, tools, permissions | Pi harness, profiles, tool declarations and durable approval signals |
| packages/gateway, channels | HTTP controls, streaming client, direct messages and Telegram operator queue |
| packages/database, memory, skills, scheduler | SQLite migrations, FTS5, versioned Markdown and cron jobs |
| packages/sandbox/sbx, mcp, credentials | Isolated commands, MCP client and process environment filtering |
| packages/config, observability | Validation, OpenTelemetry spans and activity reporting |
| kits, skills, migrations, tests | SBX mixins, examples, schema, recovery and end-to-end checks |

The primary conversation serves the CLI, dashboard and Telegram operator's /ask command. Ordinary direct messages have separate histories and read-only access to bundled skills. The primary assistant can read memory, inspect jobs, discover MCP tools and load active skills. Model-proposed memory writes, skill drafts, delegation, sandbox commands and MCP execution wait for an explicit decision. Unrecognized tools are blocked. The gate binds a decision to the task, arguments and relevant endpoint configuration. Decisions expire after 24 hours. Cancelling a wait does not undo an external action.

The assistant can propose reusable procedures after complex tasks. Proposals require approval before storage and a separate operator action before activation. Skills are instructions, never auto-installed executables. The assistant retrieves up to four matching saved facts with FTS5. Use recall for additional searches. Forgetting a fact removes its search record. Earlier transcripts can still contain it.

The worker pool runs up to three independent Pi conversations with researcher, developer, reviewer, operator and planner profiles. Workers can search and read bundled procedures. They cannot access private skills, memory or execution tools. Supply source material in the prompt. To execute code, use the primary conversation's approved SBX tool. Scheduled jobs use a unique schedule/time key, coalesce missed intervals into one run and reuse their submission on recovery. Activity counts final response usage observed by the host. Intermediate turns, retries and interrupted waits can make actual costs higher.

## Working with specialists

For a quick question, Tasuke can answer directly. Before a model request, Tasuke ranks skills by name, description and common technical shorthand. It supplies up to four candidates and can load one short procedure automatically when the match is clear. A short follow-up such as “Check that again” can reuse terms from the preceding request. This is keyword matching, so ask for a skill by name if the match is ambiguous. The full catalog remains searchable.

| Need | Ask Tasuke to… |
| --- | --- |
| Evidence assessment | Consult a researcher to find the weakest claim in a report and explain what could refute it. |
| A second opinion | Consult a reviewer to find a concrete failure case for a proposed patch. |
| Implementation | Ask a developer to turn a contract into code and a regression test. |
| Incident analysis | Have an operator distinguish the top two hypotheses using the supplied telemetry. |
| Planning | Ask a planner to identify a risky dependency and the smallest testable milestone. |

The primary conversation can use **consult** to get a specialist's answer before replying. Inspect the profile and brief in the approval request. The specialist receives the approved brief and access to built-in skill readers. Private memory and the parent transcript are not automatically copied. A brief can still contain information from the parent chat, so review it before approving. Pi Durable parks the parent tool until the child settles. A consultation incurs additional model usage. The specialist uses the same model and cannot launch further consultations.

Use **delegate** for asynchronous work that should appear under Tasks. The assistant can retrieve it later by job ID. Both actions require approval.

## Optional connections

Set only the variables you need and restart the daemon. Never commit tokens. Connections can send prompts or tool arguments to third parties.

| Variable | Purpose |
| --- | --- |
| TASUKE_HOME | Data directory, default ~/.tasuke |
| TASUKE_MODEL | Initial OpenAI model for new conversations, default gpt-5-mini |
| TASUKE_PORT | Loopback port, default 4381 |
| TASUKE_TELEGRAM_TOKEN, TASUKE_TELEGRAM_USERS | Dedicated bot token and comma-separated numeric user IDs, no spaces |
| TASUKE_TELEGRAM_OPERATOR | One allowed ID with full access to the primary conversation, task results and approvals |
| TASUKE_DISCORD_TOKEN, TASUKE_DISCORD_USERS | Discord bot token and comma-separated user IDs for direct messages |
| TASUKE_SLACK_TOKEN, TASUKE_SLACK_APP_TOKEN | Slack bot token and Socket Mode app token |
| TASUKE_SLACK_TEAM, TASUKE_SLACK_USERS | One Slack team ID and comma-separated allowed user IDs |
| TASUKE_MCP_URL, TASUKE_MCP_TOKEN | One trusted Streamable HTTP endpoint and optional bearer credential. Use HTTPS or loopback at 127.0.0.1 |
| TASUKE_SBX | Set to 1 to offer Docker Sandboxes execution |
| TASUKE_SBX_GENERAL, TASUKE_SBX_DEVELOPER, TASUKE_SBX_BROWSER | Operator-provided base kit references, each defaulting to shell |

### Messaging

Create a dedicated bot with [BotFather](https://t.me/BotFather). Use no webhook or competing polling consumer. Allowlisted private text messages are processed, including queued messages. Send /start to test connectivity and /new to switch to a fresh private history. The designated operator can use these commands.

| Command | Effect |
| --- | --- |
| /ask followed by text | Queue work in the primary conversation while the bot continues receiving decisions |
| /approvals | List pending tools and arguments |
| /approve ID or /deny ID | Decide a single action |
| /tasks or /result ID | Inspect recent jobs or retrieve a result |

Configuring an operator forwards approval details to that Telegram account. Only designate your own trusted ID. Ordinary Telegram replies checkpoint chunks. A crash between sending and saving a checkpoint may repeat a message. Operator replies retry as whole messages. A slow ordinary conversation may delay polling.

For Slack enable Socket Mode and direct message events for your app. For Discord configure a bot that accepts DMs. Both adapters support /new. Delivery for Slack and Discord is best effort. These credentials do not grant access to owner controls.

### Docker Sandboxes

Install [Docker Sandboxes](https://docs.docker.com/reference/cli/sbx/) on the daemon host. Use trusted base kits that provide sh and any tools required by the task. The three local mixins add guidance. The browser mixin requires a browser-equipped base for automation. Check the live path before enabling the integration.

```sh
sbx version
TASUKE_TEST_SBX=1 node --test tests/integration/platform.test.ts
```

The adapter creates a unique sandbox from an empty temporary working directory, runs a foreground command and removes the sandbox. There is no host shell fallback. Each call is disposable. Include clone, build, test and patch output in the same command. No persistent workspace, automatic private Git authentication or artifact export is provided. Command output is limited to the final 30,000 characters. Each CLI operation has a three-minute timeout. Review network and credential settings on the SBX host before enabling it. Check Sandboxes for interrupted creation or failed cleanup.

## Development and operations

```sh
pnpm verify
CHROMIUM_PATH=/path/to/chromium pnpm verify
```

Verification runs TypeScript checks, the web build and Node tests. Browser testing skips without a Chromium binary. The SBX smoke test is opt-in. The other tests need no external credentials. They cover abrupt interruption, duplicate submissions, approval recovery, routing, scheduler recovery, FTS edits, skill rollback, a local MCP service and simulated sandbox execution.

The daemon stores unencrypted private data. Restrict access to TASUKE_HOME. Back up the whole directory while the daemon is stopped, including session.sqlite, session.sqlite.app.sqlite and telegram.sqlite. Restore them together. The database package applies idempotent migrations. An exclusive SQLite lock protects against a second local writer. Keep a backup before upgrading experimental Pi dependencies.

The operator API exposes GET /health, GET /v1/state, POST /v1/control and POST /v1/ask. Use JSON bodies. The ask route takes content and requestId. Stream events are request, partial, done and error. Each partial is a replacement snapshot. Reconnect by repeating the POST with the original ID. See packages/gateway/control.ts for the control actions.

Tasuke is designed for one trusted operator. There is no multi-tenant administration, built-in secrets vault or provider spending cap. The default OpenTelemetry API needs a host exporter to send spans.
