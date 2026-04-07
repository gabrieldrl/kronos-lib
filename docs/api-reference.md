# Kronos Worker API Reference

All routes on the Kronos Cloudflare Worker. Unless noted, requests require `Authorization: Bearer <token>` (see [Authentication](./authentication-and-permissions.md) for token types).

## Platform Routes (Delegated Auth)

All `/v1/platform/*` routes authenticate via `authenticateDelegatedRequest` and support CORS preflight.

### Memory

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/v1/platform/ingest` | `memory.write` | Ingest content into memory. Requires `Idempotency-Key` header. |
| POST | `/v1/platform/query` | `memory.read` (derived) | Agentic memory query. Respects `all_memory` vs `scoped_memory` mode. |
| GET | `/v1/platform/memory-stats` | `memory.read` (derived) | Memory statistics (artifact, observation, claim counts). |

### Grant

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/v1/platform/grant` | Any valid token | Grant summary: permissions, app info, MCP server, scope IDs. |
| GET | `/v1/platform/grant/llm-usage` | `costs.read` or `llm.proxy` | Monthly LLM usage aggregation. |

### Delegated Tokens

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/v1/platform/delegated-tokens` | Access token, composite key, or client secret only | Create a short-lived delegated browser token. |

### Scopes

Client apps can only list and read scopes. Create, update, delete, and refresh are dashboard-only (require `scopes.write`, which is only granted to the system web grant).

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/v1/platform/scopes` | `scopes.read` | List all scopes for the user. |
| POST | `/v1/platform/scopes` | `scopes.write` (dashboard-only) | Create a new scope. Proxied to Mastra. |
| GET | `/v1/platform/scopes/:scopeId` | `scopes.read` | Get scope detail. |
| PATCH | `/v1/platform/scopes/:scopeId` | `scopes.write` (dashboard-only) | Update scope spec. Proxied to Mastra. |
| POST | `/v1/platform/scopes/:scopeId/refresh` | `scopes.write` (dashboard-only) | Refresh scope membership. |
| DELETE | `/v1/platform/scopes/:scopeId` | `scopes.write` (dashboard-only) | Delete a scope. Proxied to Mastra. |

### Triggers

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/v1/platform/triggers` | `automations.read` | List all triggers. |
| POST | `/v1/platform/triggers` | `automations.write` | Create a trigger (NL or explicit). |
| GET | `/v1/platform/triggers/:id` | `automations.read` | Get trigger detail with execution counts. |
| GET | `/v1/platform/triggers/:id/executions` | `automations.read` | List trigger executions. |
| PUT | `/v1/platform/triggers/:id` | `automations.write` | Update a trigger. |
| DELETE | `/v1/platform/triggers/:id` | `automations.write` | Delete a trigger. |

### Skills

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/v1/platform/skills/manage` | `skills.read` or `skills.write` | Multiplexed endpoint. Body `operation` field selects: `list`, `read`, `create`, `update`, `delete`. |

### MCP Servers

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/v1/platform/mcp-servers/:id` | `mcp.read` | Get MCP server details. |
| POST | `/v1/platform/mcp-servers/:id/connect` | `mcp.connect` | Get short-lived MCP access token for a specific server. |
| POST | `/v1/platform/mcp/connect` | `mcp.connect` or memory read | Connect to the grant's auto-managed MCP server. |
| POST | `/v1/platform/grant-mcp/connect` | Same as above | Alias for `/v1/platform/mcp/connect`. |

### LLM Proxy

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/v1/platform/llm/chat/completions` | `llm.proxy` | OpenAI-compatible chat completions. Supports streaming via `stream: true`. |

### Costs

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/v1/platform/costs/summary` | `costs.read` | Aggregated cost summary. |
| GET | `/v1/platform/costs/breakdown` | `costs.read` | Daily cost breakdown. Query: `days` (1-30). |
| GET | `/v1/platform/costs/usage/ingest-averages` | `costs.read` | Ingest usage averages. Query: `days` or `all`. |

### Wallet

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/v1/platform/wallet` | Any valid token | Get wallet balance. |
| GET | `/v1/platform/wallet/transactions` | Any valid token | List wallet transactions. Query: `limit`, `offset`. |

---

## Webhook Routes (Delegated Auth)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/v1/webhooks/billing-usage` | Get configured billing usage webhook. |
| PUT | `/v1/webhooks/billing-usage` | Configure billing usage webhook. |
| DELETE | `/v1/webhooks/billing-usage` | Remove billing usage webhook. |
| POST | `/v1/webhooks/verify` | Verify webhook signature. |
| POST | `/v1/webhooks/billing-usage/verify` | Verify billing webhook signature. |

---

## MCP Protocol Endpoint

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/mcp/:server_id` | Unauthenticated (discovery) | MCP server capability discovery. |
| POST | `/mcp/:server_id` | `Bearer <mcp_access_token>` | MCP streamable HTTP transport. Tools: `query_memory`, `remember`. |

---

## Internal Routes (Secret Auth)

Authenticated via `X-Kronos-Internal-Secret` header.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/v1/l3-coordinator/reset` | Clear stuck processing lock on the L3 Durable Object. |
| POST | `/v1/l3-coordinator/poke` | Clear stale active state and kick the drain loop. |
| GET | `/v1/l3-coordinator/health` | Check DO queue state. |
| POST | `/v1/internal/skills/manage` | Internal skill management for trusted services. |
| POST | `/v1/platform/internal/dashboard-ingest` | Ingest from the Kronos dashboard (first-party). |
| POST | `/v1/platform/internal/dashboard-query` | Memory query from the dashboard. |
| POST | `/v1/platform/internal/ensure-system-web-grant` | Ensure the system web grant exists for a user. |

---

## Queue Consumers

| Queue | Handler | Description |
|-------|---------|-------------|
| `kronos-chunk` | `handleChunkBatch` | Split artifacts into chunks (16k/500 overlap). |
| `kronos-embed` | `handleEmbedBatch` | Generate Voyage AI embeddings (pgvector). |
| `kronos-dispatch` | `handleDispatchBatch` | Create processing jobs, call Mastra for L2 extraction. |
| `kronos-l3` | `handleL3Batch` | Forward work items to UserMemoryCoordinator DO. |

---

## Cron (Scheduled)

Runs on a configured schedule (e.g. every minute):

1. **Reconcile stale triggers**: reset triggers stuck in processing state.
2. **Fire due triggers**: load triggers where `next_run_at <= now()`, POST to `MASTRA_SERVER_URL/v1/triggers/execute`, advance `next_run_at` or delete (one-off).
3. **Layer 4 plugin schedules**: load due plugin schedules, enqueue runs on the UserMemoryCoordinator DO.

---

## Scratchsheet

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/v1/scratchsheet` | Delegated auth | Dynamic scratchsheet for a user. |

---

## Health

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | None | Returns `{ status: "ok" }`. |
