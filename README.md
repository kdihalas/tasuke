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

## Architecture and next steps

The CLI calls src/runtime.ts, which opens Pi Durable, registers the provider, resumes work and reads committed assistant entries. No shell tools or filesystem access are granted to the model.

1. Move harness ownership to a single Fastify daemon. Verify two CLI clients can reconnect to the same submission without duplicate work.
2. Add authenticated Telegram routing and approval gates. Verify approvals survive a restart and cannot cross identities.
3. Route coding tools through Docker SBX with per-project workspaces. Keep credentials and journals on the host. Verify workspace recovery before retrying writes.
4. Add searchable memory, reviewed skills and scheduled tasks in a separate application database.
