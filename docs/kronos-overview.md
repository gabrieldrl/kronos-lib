# Kronos — System Overview

Kronos is a personal knowledge graph and memory system. Users ingest content (notes, emails, conversations), which Kronos structures into artifacts, observations, and claims via a multi-layer extraction pipeline. Third-party applications connect via OAuth 2.0 to read, write, and query a user's memory on their behalf.

## Components

```
┌─────────────────────────────────────────────────────────────────────┐
│ Kronos Platform                                                     │
│                                                                     │
│  ┌──────────────┐   ┌──────────────┐   ┌───────────────────────┐   │
│  │ kronos       │   │ kronos/mastra│   │ kronos-nextjs         │   │
│  │ (CF Worker)  │◄──┤ (Mastra srv) │   │ (Dashboard + OAuth    │   │
│  │              │──►│              │   │  server)              │   │
│  └──────┬───────┘   └──────────────┘   └───────────────────────┘   │
│         │                                                           │
│  ┌──────┴───────┐                                                   │
│  │ Supabase     │                                                   │
│  │ (Postgres +  │                                                   │
│  │  pgvector)   │                                                   │
│  └──────────────┘                                                   │
│                                                                     │
│  ┌──────────────┐                                                   │
│  │ kronos-lib   │  TypeScript SDK consumed by client apps           │
│  │ (@gdrl/      │                                                   │
│  │  kronos-lib) │                                                   │
│  └──────────────┘                                                   │
└─────────────────────────────────────────────────────────────────────┘

Client apps (e.g. Mercury) connect via OAuth 2.0 using kronos-lib.
```

### kronos (Cloudflare Worker)

The core API server. Handles HTTP requests, queue consumers, a Durable Object coordinator, and cron-driven triggers. Deployed on Cloudflare Workers with:

- **Queues**: `kronos-chunk`, `kronos-embed`, `kronos-dispatch`, `kronos-l3` for the ingest pipeline
- **Durable Object**: `UserMemoryCoordinator` — one per user, serializes artifact claim synthesis and Layer 4 plugin execution
- **Cron**: fires due triggers and Layer 4 plugin schedules
- **KV**: `MEMORY_STATS_CACHE` for scope/stats caching

### kronos/mastra (Mastra Server)

The AI/ML backend. Runs extraction workflows, agentic memory queries, scope management, trigger NL classification, and Layer 4 plugin orchestration. Communicates with the worker over HTTP, authenticated by `X-Kronos-Internal-Secret`.

### kronos-nextjs (Dashboard)

The user-facing web application. Provides:

- User login (Supabase email magic link)
- Memory management: ingest, query, view stats and activity logs
- Scope creation and management
- MCP server management
- OAuth app registration (developer portal)
- Grant management (connected apps, consent, revocation)
- Wallet and billing
- AI-powered home assistant (ToolLoopAgent with Kronos tools)
- Full OAuth authorization server (`/oauth/authorize`, `/oauth/token`, `/oauth/revoke`)

### kronos-lib (SDK)

TypeScript SDK for third-party app integration. Provides `KronosClient` (OAuth flows, `forUser()` for delegated operations), React components, and AI SDK integration.

---

## Memory Pipeline

Content flows through a multi-stage pipeline:

```
Ingest (HTTP POST)
    │
    ▼
┌─────────┐     ┌─────────┐     ┌──────────┐     ┌─────────┐
│ Chunker │────►│Embedder │────►│Dispatcher│────►│L3 Queue │
│ (Queue) │     │ (Queue) │     │ (Queue)  │     │ (Queue) │
└─────────┘     └─────────┘     └──────────┘     └─────────┘
                                                       │
                                                       ▼
                                          ┌────────────────────┐
                                          │UserMemoryCoordinator│
                                          │   (Durable Object)  │
                                          └─────────┬──────────┘
                                                    │
                                          ┌─────────▼──────────┐
                                          │ Artifact Claim      │
                                          │ Synthesis (Mastra)  │
                                          └─────────┬──────────┘
                                                    │
                                          ┌─────────▼──────────┐
                                          │ Layer 4 Plugins     │
                                          │ (Mastra workflows)  │
                                          └────────────────────┘
```

1. **Ingest**: Accepts text content with `source_type`, `priority`, and metadata. Creates an artifact and ingest run. Deduplicates by source hash.
2. **Chunker**: Splits artifact text into chunks (16k chars, 500 overlap). Writes `artifact_chunks` rows. Enqueues each chunk for embedding.
3. **Embedder**: Generates Voyage AI (`voyage-3`) vector embeddings. Writes to `artifact_chunk_embeddings` (pgvector). Enqueues for dispatch.
4. **Dispatcher**: Creates a processing job. Calls Mastra `POST /v1/jobs/process-chunk` for Layer 2 extraction (observations, claims, entity resolution). Optionally enqueues for L3.
5. **L3 Queue**: Forwards work items to the per-user `UserMemoryCoordinator` Durable Object.
6. **UserMemoryCoordinator**: Serializes processing per user. Calls Mastra for artifact claim synthesis, then triggers Layer 4 plugin workflows.

### Memory Query

Queries go through the Mastra agentic memory endpoint:

```
Client → Worker (POST /v1/platform/query) → Mastra (POST /v1/query-agentic-memory)
```

Queries respect `all_memory` vs `scoped_memory` read modes based on the grant's permissions.

---

## Scopes

Scopes define named subsets of a user's memory. Each scope has:

- **`name`**: human-readable label
- **`include_query`**: semantic query that defines what memory belongs to this scope
- **`match_mode`**: `broad` or `strict`

Scopes are managed through Mastra (which handles the semantic matching) and cached in KV. MCP servers and grants can be bound to specific scopes to restrict what memory a third-party app can access.

---

## Triggers

Triggers fire webhooks when conditions are met. Three types:

| Type | Description |
|------|-------------|
| `cron_recurring` | 5-field UTC cron expression, fires on schedule |
| `cron_oneoff` | Fires once at a specific `scheduled_at` timestamp |
| `nl_webhook` | Natural language description, classified by Mastra's LLM pipeline |

Each trigger has a `webhookUrl`, `webhookSecret` (for payload signing), and optional `onTriggered` action:

- `{ run: 'skill', skill_id }` — execute a skill
- `{ run: 'freeform', freeform }` — arbitrary action description

The worker's cron handler fires due triggers by calling `MASTRA_SERVER_URL/v1/triggers/execute`.

---

## Skills

Skills are versioned, file-based knowledge units. Each skill has:

- A `SKILL.md` file with instructions
- Optional additional files (`markdown-file`, `script`, `template`)
- Versioned revisions (`r1`, `r2`, ...)
- Metadata and manifest (`skill-manifest-v1`)

Skills can be internal (`__internal_*` prefix) or user-facing. The **context graph** is a special internal skill that provides structured procedures.

---

## MCP (Model Context Protocol)

Kronos exposes MCP servers that allow AI assistants to interact with user memory:

- **`query_memory`** tool: semantic memory search with wallet debit for metered usage
- **`remember`** tool: ingest new content into memory

MCP servers are per-user or per-grant. Grant-scoped MCP servers are system-managed and automatically bound to the grant's scope configuration. Access tokens are short-lived (`mcp_st_` prefix, ~7 day TTL).

The MCP endpoint is `GET/POST /mcp/:server_id` on the worker, using the MCP streamable HTTP transport.

---

## LLM Proxy

Kronos proxies LLM calls for usage tracking and spend control:

```
Client → Worker (POST /v1/platform/llm/chat/completions) → OpenRouter
```

Features:
- OpenAI-compatible API (works with Vercel AI SDK, Mastra, any OpenAI client)
- Per-grant model allowlists (`llm_models` on the grant)
- Usage tracking in `llm_usage_records`
- Wallet debit for metered calls
- Spend limits per grant
- Conversation grouping via `X-Conversation-Id` header
- Streaming support (SSE)

---

## Wallet and Billing

Each Kronos user has a prepaid wallet (`kronos_wallets`). Operations that cost money (LLM calls, metered MCP queries) debit the wallet. The wallet tracks:

- Balance
- Transaction ledger (top-ups, debits by type)

Apps can configure billing usage webhooks to receive notifications when usage thresholds are hit.

---

## Durable Object: UserMemoryCoordinator

One coordinator per `(appId, tenantUserId)` pair. Responsibilities:

- **Serial processing**: only one active job at a time per user
- **Work item types**: `artifact` (claim synthesis + L4) and `plugin_run` (L4 only)
- **Queue management**: up to 500 pending items, deduplication by job key
- **Alarm-driven**: uses CF Durable Object alarms for queue draining and watchdog
- **Stale job cleanup**: active jobs older than 5 minutes are cleared
- **Timeout**: artifact synthesis times out after 4 minutes
