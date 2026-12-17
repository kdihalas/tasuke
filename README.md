# Tasuke 助け

A self-hosted personal assistant built on Pi Durable. Tasuke means help or assistance.

## First conversation

Use Node 24.12+ and pnpm 11.25.0. Supply OPENAI_API_KEY through your shell or secrets manager. Model calls may incur charges.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm start "My project is called Tasuke."
pnpm start "What is my project called?"
```

The CLI owns one local conversation in ~/.tasuke/session.sqlite. Use one process at a time. Treat the database as private, unencrypted conversation history. TASUKE_HOME points to an alternate directory. TASUKE_MODEL selects the initial OpenAI model for a new conversation (default gpt-5-mini).

If interrupted, retry the same prompt with the printed ID to reconnect to the original submission.

```sh
TASUKE_REQUEST_ID=example-001 pnpm start "Tell me about Ueno."
```

Only reuse an ID for the same request. An interrupted provider call may be repeated and charged again. Tests use Pi's offline faux provider and temporary SQLite journals, including a subprocess that exits during generation.

## Remote CLI

HTTP and CLI clients share one primary conversation. Telegram chats have separate conversations. Anyone with the token can access that conversation and spend the provider budget. Use this for one trusted user. Run the server on a host with OPENAI_API_KEY configured, and store the generated token securely for the client.

```sh
export TASUKE_TOKEN="$(openssl rand -hex 32)"
pnpm daemon
```

The server listens on 127.0.0.1 port 4381 by default. Override the port with TASUKE_PORT. Keep it on loopback. From a second machine, run an SSH tunnel in a separate terminal, replacing user@host with your SSH destination.

```sh
ssh -NT -L 127.0.0.1:4381:127.0.0.1:4381 user@host
```

From the client checkout with dependencies installed, set TASUKE_TOKEN to the same value through your secret manager. The client needs no model key. Skip the SSH tunnel when testing on the same machine.

```sh
export TASUKE_URL=http://127.0.0.1:4381
pnpm start "What is my project called?"
```

On disconnect the daemon continues working. To reconnect, repeat the same command with TASUKE_REQUEST_ID set to the printed ID. The ID identifies the original submission even if the text changes. A retry receives the latest available text, then new snapshots. Short responses may arrive in one event. After a daemon crash, restart with the same TASUKE_HOME to resume pending work.

## Telegram private chats

Telegram is disabled by default. Use a dedicated bot from [BotFather](https://t.me/BotFather) with no webhook and no other polling process. Configure the daemon with OPENAI_API_KEY and TASUKE_TOKEN as above. Supply TASUKE_TELEGRAM_TOKEN from your secrets manager, then replace the example Telegram user ID below with your numeric ID. Never commit either token.

```sh
export TASUKE_TELEGRAM_USERS=123456789
pnpm daemon
```

For additional trusted users, separate IDs with commas and no spaces. Only private text messages from allowed senders are processed. The bot ignores groups, other bots and attachments. Messages go to the configured model provider. Allowed users share the provider budget.

1. Send /start in a private chat to verify routing without calling the model.
2. Send a short question. Restart the daemon and ask a follow-up to verify continuity.
3. Use /new to switch to a fresh conversation. Earlier history remains on disk.

The daemon uses outbound long polling. It will process pending messages, so use a fresh bot if the old queue may contain unwanted requests. One consumer processes updates sequentially. A slow model call or Telegram retry delays later messages. Long replies are sent in plain text chunks. Failed sends retry with backoff except permanent HTTP 400 or 403 rejections. A crash between Telegram accepting a chunk and the local checkpoint may repeat that chunk.

The Telegram cursor and chat mappings live in telegram.sqlite. Stop the daemon and back up or restore the entire TASUKE_HOME directory together. Mixing mappings and conversations from different snapshots risks routing a chat to the wrong history.

## HTTP contract

All routes require a Bearer token. Use GET /health to check availability. POST /v1/ask accepts a JSON body up to 64 KiB.

```json
{"requestId":"example-001","content":"Tell me about Ueno."}
```

The SSE stream carries JSON strings. The request event confirms durable admission. Each partial replaces the current text. The done event contains the complete answer. An error event indicates failure even if the stream opened with HTTP 200. Clients reconnect by repeating the POST. There is no separate replay log.

## Architecture and next steps

The standalone CLI and daemon share src/runtime.ts and use an exclusive SQLite lock in the data directory. Pi Durable owns submissions, deduplication, generation and recovery. The HTTP server watches committed state filtered by submission ID. Disconnecting cancels only the client's wait. The model has no filesystem or shell tools.

1. Add approval gates. Verify approvals survive a restart and cannot cross identities.
2. Route coding tools through Docker SBX with per-project workspaces. Keep credentials and journals on the host. Verify workspace recovery before retrying writes.
3. Add searchable memory, reviewed skills and scheduled tasks in a separate application database.
