# Tasuke 助け

Tasuke is a self-hosted personal assistant built with TypeScript and Pi Durable. One process owns the journal. The CLI, web dashboard and optional messaging adapters connect to that process. An operator can review actions before they run, inspect saved facts, activate skill revisions and schedule background work.

## Skill library

Browse the [72 built-in skills](skills/README.md) across planning, research, communication, productivity, engineering, delivery, reliability, cloud, data, agent operation, writing and automation. All ship with YAML frontmatter and verification steps. The dashboard supports category filters, full document previews and revision activation. Run `pnpm skills:check` to validate the built-ins and examples.

## Start locally

Use Node.js 24.12 or newer and pnpm 11.25.0. OpenAI and Jev requests can incur charges. The tests use simulated providers.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm config:init
```

Edit `~/.tasuke/config.json`. The starter includes a random operator token, creates the file with mode 0600 and refuses to overwrite an existing file. Replace the two API key references with your keys for a single-file setup, or supply `OPENAI_API_KEY` and `TYPESAFE_API_KEY` through your secret manager. The operator token is the value of `server.token`. Keep it private.

```sh
pnpm config:check
pnpm daemon
```

Open [the dashboard](http://127.0.0.1:4381) and enter the token. The web shell is public on the loopback listener. All data, control and health routes require a Bearer token. The browser keeps it in memory until reload. Every holder has operator access. Keep the daemon off the public internet.

1. In Chat, ask Tasuke to use the remember tool to save a preference. Review the exact proposal under Approvals. Approve once, then search Memory for the fact.
2. In Tasks, select reviewer and paste a change for review. Inspect its output in Tasks. Jobs use the shared personality, selected role and supplied prompt.
3. In Skills, add a named Markdown procedure, inspect the draft and activate it. Ask Tasuke to load the skill by name. Activating an older version rolls back.
4. In Schedules, enter a five-field cron expression such as `0 8 * * 1-5` and a time zone such as `Asia/Tokyo`. Completed runs appear under Tasks.

### Sign in with ChatGPT instead of an OpenAI API key

In `~/.tasuke/config.json`, replace the `openai` section with `"openai": { "provider": "openai-codex" }`. Omit the API-mode model (`gpt-5-mini`); Codex mode defaults to `gpt-6-luna`. Finish any in-flight work before switching providers.

With the daemon stopped, run `pnpm config:login` in an interactive terminal and open the printed link. If the browser cannot reach the local callback, paste the final browser URL into the terminal prompt. Tasuke keeps its own credentials in `codex-auth.json` in the data directory; treat this file as a secret. Re-run login if access expires. Then run `pnpm config:check` and `pnpm daemon` as usual.

Chat uses your plan’s Codex allowance. Jev still requires `TYPESAFE_API_KEY`. Voice transcription is not covered by this sign-in and still requires a separate `OPENAI_API_KEY` in the daemon environment.

### Configuration

[config.example.json](config.example.json) shows every integration. Start with the generated file and copy only the sections you use. For example, a single local file can contain the following settings. Keep the generated token and replace the example credentials.

```json
{
  "server": { "port": 4381, "token": "REPLACE_WITH_THE_GENERATED_TOKEN" },
  "cli": { "url": "http://127.0.0.1:4381" },
  "openai": { "apiKey": "YOUR_OPENAI_KEY", "model": "gpt-5-mini" },
  "jev": { "apiKey": "YOUR_TYPESAFE_KEY" },
  "sandbox": { "enabled": false }
}
```

- The daemon and CLI read `~/.tasuke/config.json` or `$TASUKE_HOME/config.json`. Set `TASUKE_CONFIG` to choose another file. Explicit paths must exist except during initialization. Tasuke never searches the current repository for configuration.
- Set `dataDir` for journal, database and identity storage. Relative paths resolve from the configuration file's directory. Existing `TASUKE_HOME` takes precedence.
- Secrets accept a literal string or an object such as `{"env":"MY_PRIVATE_KEY"}`. Inline secrets are plaintext. Keep the file private and out of version control. Channel IDs must be strings, including numeric Discord and Telegram IDs.
- Existing environment variables override the corresponding fields. `TASUKE_MCP_SERVERS` replaces the complete named server map. Environment-only deployments continue working without a config file.
- Run `pnpm config:check` to validate the effective daemon settings locally. It checks configuration and secret presence without calling the providers. Restart the daemon to apply changes.
- Omit `cli.url` to run a standalone CLI. A remote CLI needs only the URL and operator token. Keep `TASUKE_REQUEST_ID` per invocation because reusing it returns an earlier submission.

### Identity

On startup Tasuke creates missing identity files in `~/.tasuke` (or `TASUKE_HOME`). Existing lowercase `soul.md` and `user.md` work when the uppercase names are absent. Edit them on disk or in **Settings → Identity**. Changes take effect on the next model request. Each file supports up to 16 KiB of Markdown.

- [SOUL.md](packages/agents/templates/SOUL.md) defines the voice and judgment shared by the primary assistant, channel conversations and specialists. Keep personal information out of it.
- [USER.md](packages/agents/templates/USER.md) starts blank apart from comments. Replace them with plain text such as “Start with a recommendation and show the tradeoffs in a table.” The primary conversation includes this profile on every request, including the default operator chats on Discord and Telegram and their `/ask` requests. Isolated channel chats and specialists do not load it. Review briefs for sensitive details before approving them.

The files are stored locally in plain text. Anyone with the operator token can read and edit both. The model provider receives the applicable content and replies may repeat it. Keep secrets out of both files. Neither file grants permissions. Saving or forgetting a fact in SQLite memory leaves these documents unchanged.

### CLI

With the daemon running, use `cli.url` and the matching `server.token` in your client configuration, or use environment overrides. To access a remote host, first forward its loopback port using `ssh -NT -L 127.0.0.1:4381:127.0.0.1:4381 user@host`.

```sh
export TASUKE_URL=http://127.0.0.1:4381
pnpm start "Summarize what you remember about my project."
```

Without `cli.url` or `TASUKE_URL`, the CLI opens the local journal itself and requires both provider keys. Remote clients only need the daemon URL and token. Stop the daemon first. A local interactive terminal prompts for approval. Noninteractive local execution denies gated actions. Scheduled and delegated jobs run when the daemon is active. With the remote CLI, approve in the dashboard or via the designated Telegram operator.

On disconnect retry the same prompt with the printed ID in TASUKE_REQUEST_ID. The original submission wins even if the prompt changes. After a crash restart with the same data directory. Retried provider calls can incur additional charges.

## Architecture

```mermaid
flowchart TD
  Web[React dashboard] --> API[Fastify gateway]
  CLI[Remote CLI] --> API
  API --> Pi[Pi Durable]
  Channels[Telegram, Slack, Discord] --> Pi
  Pi --> Jev[Required Jev decision]
  Jev --> Chat[Chat generation]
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
| packages/decisions | Required Jev routing, response checks and persistent decisions |
| packages/runtime, agents, tools, permissions | Pi harness, profiles, tool declarations and durable approval signals |
| packages/gateway, channels | HTTP controls, streaming client, direct messages and shared Discord and Telegram operator queues |
| packages/database, memory, skills, scheduler | SQLite migrations, FTS5, versioned Markdown and cron jobs |
| packages/sandbox/sbx, mcp, credentials | Isolated commands, MCP client and process environment filtering |
| packages/config, observability | Validation, OpenTelemetry spans and activity reporting |
| kits, skills, migrations, tests | SBX mixins, examples, schema, recovery and end-to-end checks |

The CLI, dashboard and default operator chats on Discord and Telegram share the primary conversation. Ordinary direct messages have separate histories and read-only access to bundled skills. The primary assistant can read memory, inspect jobs, discover MCP tools and load active skills. Model-proposed memory and identity writes, recurring briefings, skill drafts, delegation and sandbox commands wait for an explicit operator decision. MCP discovery and execution do not ask for approval. Unrecognized tools are blocked. The gate binds a decision to the task, arguments and relevant endpoint configuration. Decisions expire after 24 hours. Cancelling a wait does not undo an external action.

The assistant can propose reusable procedures after complex tasks. Proposals require approval before storage and a separate operator action before activation. Skills are instructions, never auto-installed executables. The assistant retrieves up to four matching saved facts with FTS5. Use recall for additional searches. Forgetting a fact removes its search record. Earlier transcripts can still contain it.

The worker pool runs up to three independent Pi conversations with researcher, developer, reviewer, operator and planner profiles. Workers can search and read bundled procedures. They cannot access private skills, memory or execution tools. Supply source material in the prompt. To execute code, use the primary conversation's approved SBX tool. Scheduled jobs use a unique schedule/time key, coalesce missed intervals into one run and reuse their submission on recovery. Activity counts final response usage observed by the host. Intermediate turns, retries and interrupted waits can make actual costs higher.

## Required Jev routing

Tasuke uses the [TypeSafe SDK](https://github.com/typesafe-ai/typesafe-sdk-js) and `jev-latest` before assistant generation across all clients, scheduled jobs and specialists. The daemon and standalone CLI validate key presence at startup. The first uncached request verifies actual access. A missing decision, invalid response, timeout (five seconds) or service error stops that request before chat generation. After fixing the issue, submit a fresh request with a new ID. Commands such as viewing jobs and deciding approvals still work during an outage on a running daemon.

One System One call selects a built-in procedure, rates complexity, recommends a specialist and decides whether to retrieve matching owner memories automatically. A choice below 50% confidence yields no selection. Local matching supplies additional candidate names, including eligible private skills. Only the selected short procedure loads automatically. Memory lookup requires a primary conversation and a probability of at least 0.5. The assistant can still use recall explicitly. Specialist suggestions carry no permissions. Consultations and delegation continue through the approval gate.

**Data sharing.** TypeSafe receives up to 4,000 characters of request text, conversation scope and built-in skill names and descriptions. Short follow-ups may include part of the previous user request. This can include transcribed speech, job prompts and specialist briefs. Tasuke excludes image bytes, the standard attachment text block and consolidation fact list, and routes before adding USER.md, private skills or retrieved facts. Redaction covers some common token formats only. Keep secrets out of prompts. The chat provider separately receives the assembled context.

SQLite stores a hash of the scoped routing input, the decision, timestamp and latency. A matching decision can be reused across tool steps and crash recovery. Internal Pi journal summarization runs separately. Open **Activity → Recent Jev decisions** to inspect the last 20 decisions. The chat cost figure excludes Jev charges.

## Working with specialists

A short follow-up such as “Check that again” can reuse terms from the preceding request. Tasuke offers up to four skill candidates and keeps the full catalog searchable.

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

Use the corresponding sections from [config.example.json](config.example.json) or these environment overrides and restart the daemon. Never commit tokens. Connections can send prompts or tool arguments to third parties.

| Variable | Purpose |
| --- | --- |
| TASUKE_HOME | Data directory, default ~/.tasuke |
| TASUKE_MODEL | Initial OpenAI model for new conversations, default gpt-5-mini |
| TASUKE_PORT | Loopback port, default 4381 |
| TASUKE_TELEGRAM_TOKEN, TASUKE_TELEGRAM_USERS | Dedicated bot token and comma-separated numeric user IDs, no spaces |
| TASUKE_TELEGRAM_OPERATOR | One allowed ID with full access to the primary conversation, task results and approvals |
| TASUKE_DISCORD_TOKEN, TASUKE_DISCORD_USERS | Discord bot token and comma-separated user IDs for direct messages |
| TASUKE_DISCORD_OPERATOR | One allowed numeric Discord user ID with access to the primary conversation, job results and approvals |
| TASUKE_SLACK_TOKEN, TASUKE_SLACK_APP_TOKEN | Slack bot token and Socket Mode app token |
| TASUKE_SLACK_TEAM, TASUKE_SLACK_USERS | One Slack team ID and comma-separated allowed user IDs |
| TASUKE_MCP_SERVERS | JSON object mapping names to trusted Streamable HTTP endpoints or local stdio servers |
| TASUKE_MCP_URL, TASUKE_MCP_TOKEN | Original single endpoint and optional bearer credential, registered as `default` |
| TASUKE_SBX | Set to 1 to offer Docker Sandboxes execution |
| TASUKE_SBX_GENERAL, TASUKE_SBX_DEVELOPER, TASUKE_SBX_BROWSER | Operator-provided base kit references, each defaulting to shell |

### Web search with SearXNG

Enable the `json` format under `search.formats` in SearXNG’s `settings.yml`. Set the full search endpoint in the Tasuke config and restart:

```json
{ "searxng": { "url": "http://127.0.0.1:8080/search" } }
```

`TASUKE_SEARXNG_URL` overrides this setting. Use HTTPS for a remote instance. The primary conversation can call `web_search` without approval; other conversations and specialists cannot. Queries go to SearXNG and can be forwarded to its configured engines, so keep private data out of them. Tasuke returns up to five results with links and snippets; it does not fetch the result pages.

### MCP servers

Add the following section to your JSON file. Replace the sample URLs and set the referenced credentials. Use only servers you trust.

```json
{
  "mcp": {
    "servers": {
      "issues": { "url": "https://issues.example.org/mcp", "token": { "env": "ISSUES_MCP_TOKEN" } },
      "metrics": { "url": "https://metrics.example.org/mcp", "token": { "env": "METRICS_MCP_TOKEN" } },
      "local": { "url": "http://127.0.0.1:8080/mcp" }
    }
  }
}
```

Names start with a lowercase ASCII letter and may contain lowercase letters, digits, hyphens and underscores up to 63 characters. Use HTTPS for remote endpoints. Plain HTTP is permitted only at `127.0.0.1`. Omit `token` for unauthenticated servers. The legacy `tokenEnv` field also works. For HTTP entries, the environment variable form accepts only `url` and optional `tokenEnv`. Keep credentials out of URLs. Invalid endpoints and missing referenced tokens prevent startup. If `TASUKE_MCP_URL` is set, leave `default` out of the JSON.

For a local stdio server, use `command` with optional `args` and `passEnv` (environment variable names, not secrets). For example, add an entry under `mcp.servers`:

```json
{ "command": "npx", "args": ["-y", "your-mcp-package@1.2.3"] }
```

Replace the example with a trusted, pinned package. Tasuke launches the binary directly, without a shell, and starts a fresh process for each discovery or call. Stdio servers are **not sandboxed**: they run as the Tasuke user. They get a small default environment plus any variables you name in `passEnv`; they can still access files the Tasuke user can read.

Restart the daemon after changing registration or credentials. **Settings → MCP servers** lists configured names. To check connectivity, ask the primary assistant “List the tools on metrics” or “Show me the tools on all registered MCP servers.” Discovery runs concurrently, reports failures per server and supports filtering by name for large catalogs.

The primary assistant calls `list_mcp` with an optional `server`. It calls `call_mcp` with `server`, `name` and a JSON object encoded in `args`. Only the original single-endpoint setup accepts an omitted server for calls. Neither operation asks for approval or receives a Jev risk check. Isolated chats and workers have no MCP access.

Treat registration as permission to run any tool that server exposes. It may read or change data, send requests, or operate your logged-in browser without interrupting you. Register only trusted servers and prefer a separate browser profile. Old `readOnly` entries are accepted for compatibility but ignored. On upgrade, previously pending MCP approval requests are closed; submit a fresh request if needed.

### Messaging

#### Discord

Use a dedicated bot that can receive direct messages. Configure the daemon with `TASUKE_DISCORD_TOKEN` from your secret manager and set `TASUKE_DISCORD_USERS` to a comma-separated list of numeric Discord user IDs. For owner access, set `TASUKE_DISCORD_OPERATOR` to your own ID from that list. Restart the daemon and DM the bot `!help`. Leave the operator unset for isolated text chats only. Server channels, group chats, bot messages and unknown users are ignored.

Send normal text to continue the primary conversation. All commands in the table below work as typed messages with either `!` or `/`. No slash-command registration is required. Try `!session study` to isolate a topic, `!main` to return, or `!briefings on` to receive scheduled results. Non-operator users can send text, request help and start a fresh chat with `!new`.

The owner can attach one Ogg recording, JPEG or supported text document per message using the limits below. The accompanying text is a caption. Keep the DM available until the attachment is read. Tasuke fetches it again by message and attachment ID before downloading. Replies update in place when possible. Long replies split into multiple messages. Use the buttons to approve, deny, cancel or view a result.

When both channels are enabled, designate only your own accounts. Each configured operator receives approval details and job status from the shared assistant. A decision on either channel resolves the request once. Named sessions and briefing preferences are separate per channel. Discord persists queued owner work in `discord.sqlite`. Messages sent while disconnected can be missed and a crash during delivery can repeat a reply.

#### Telegram

Create a dedicated bot with [BotFather](https://t.me/BotFather). Set the three Telegram variables above and restart the daemon. Use no webhook or competing polling consumer. Send `/start` in a private chat. Only allowlisted numeric accounts are accepted. Other allowed users have isolated text conversations with built-in skill readers and can use `/new`.

**Upgrade note for operators** — Plain messages from the designated operator now go straight to the primary assistant, including queued updates. This shares history, tools and USER.md with web and CLI. Set the operator only to your own trusted account. For an isolated topic, send `/session study` first. Messages keep the session chosen when queued, even after switching chats or restarting. Operator controls and notifications remain global.

#### Shared owner commands

| Owner action | What happens |
|---|---|
| Send a message | A working message updates with partial text when available, then the final answer. |
| Tap Approve or Deny | Review the tool name and arguments first. Decisions expire after 24 hours and can be consumed once. |
| `/approvals`, `/approve ID`, `/deny ID` | Review pending actions or decide by text. |
| `/session name`, `/sessions`, `/new` | Open or resume an isolated topic, list topics, or start a fresh one. |
| `/main`, `/ask text` | Return to primary or send one primary request without switching. |
| `/reset` | Return to primary and start fresh model context at the next turn boundary across all clients. Keeps stored history, memories, profiles, skills and schedules. |
| `/tasks`, `/result ID`, `/cancel ID` | Inspect recent jobs, read a result or stop a queued or running background job. Job notifications include buttons when applicable. |
| `/briefings on`, `/briefings off` | Include full scheduled results in notifications or return to status only. Delivery of full results defaults to off. |
| `/schedules`, `/unschedule ID` | Review schedules or stop future runs. Existing jobs remain. |
| `/consolidate` | Ask the primary assistant to compare up to 30 recent saved facts against USER.md and propose one recurring preference. This copies excerpts into primary history. |

Try “Every weekday at 8 am Asia/Tokyo, send a five-minute Japanese practice exercise.” Review the proposed cron expression, time zone and prompt before approving. Enable `/briefings on` for automatic delivery. Each run uses the model and requires the daemon. Scheduled planners only have the supplied prompt and built-in skills. For identity changes, try “Add a preference to USER.md to use metric units.” The assistant can propose a single line per approval. SOUL.md changes apply to everyone.

The operator can send Ogg voice notes and JPEG photos up to 5 MiB or UTF-8 text files up to 64,000 bytes (txt, md, csv, json, log, yaml, yml, ts, js, py, go, sql). Add a caption to specify the task. Voice is sent to OpenAI for transcription with OPENAI_API_KEY. Photos require an image-capable model. Transcripts, images and document text can persist in local history and go to the model provider. Keep secrets out of attachments, prompts and approvals.

Telegram receives previews, answers, job status and approval details from the connected daemon. Ordinary replies checkpoint chunks. A crash between sending and saving a checkpoint may repeat a message. Operator replies can retry as whole messages. A slow ordinary conversation may delay polling.

#### Slack

Enable Socket Mode and direct message events for your app. Slack supports isolated direct messages and `/new`. Delivery is best effort. Slack credentials do not grant access to owner controls.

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

The daemon stores unencrypted private data. Restrict access to TASUKE_HOME. Back up the whole directory while the daemon is stopped, including session.sqlite, session.sqlite.app.sqlite, telegram.sqlite and discord.sqlite. Restore them together. The database package applies idempotent migrations. An exclusive SQLite lock protects against a second local writer. Keep a backup before upgrading experimental Pi dependencies.

The operator API exposes GET /health, GET /v1/state, POST /v1/control and POST /v1/ask. Use JSON bodies. The ask route takes content and requestId. Stream events are request, partial, done and error. Each partial is a replacement snapshot. Reconnect by repeating the POST with the original ID. See packages/gateway/control.ts for the control actions.

Tasuke is designed for one trusted operator. There is no multi-tenant administration, built-in secrets vault or provider spending cap. The default OpenTelemetry API needs a host exporter to send spans.
