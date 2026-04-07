# Authentication and Permissions

Kronos uses OAuth 2.0 exclusively. There are no API keys. All requests authenticate through `authenticateDelegatedRequest` in the worker, which tries four token types in order.

## Token Types

| Prefix | Type | Lifetime | Usage |
|--------|------|----------|-------|
| `kr_ft_` | Delegated browser token | 1 hour | Browser-to-worker calls (via `KronosProvider`) |
| `kr_at_` | OAuth access token | 1 hour | Server-to-worker calls after code exchange |
| `kr_cs_...:userId` | Composite key | N/A | Server-to-server, scoped to a user (via `forUser()`) |
| `kr_cs_` | Client secret (owner) | N/A | App-level operations (no user scope) |

### Authentication Flow

```
Bearer token received
    │
    ├─ Is it a delegated browser token (kr_ft_)?
    │  └─ Yes → Look up in `delegated_tokens` table → return grant context + ops from DB row
    │
    ├─ Is it an OAuth access token (kr_at_)?
    │  └─ Yes → Look up in `oauth_access_tokens` table → derive ops from grant permissions
    │
    ├─ Is it a composite key (kr_cs_...:kronosUserId)?
    │  └─ Yes → Split on `:`, verify client secret hash, load grant for user
    │
    └─ Is it a client secret (kr_cs_)?
       └─ Yes → Load the app's owner grant (app-level, no user scope)
```

### Auth Modes

**`delegated_browser_token`** — Opaque random tokens stored in the `delegated_tokens` DB table. Created by `POST /v1/platform/delegated-tokens`. The browser obtains these through the app's backend (which calls `createDelegatedToken()`). Ops are set at creation time and stored on the row.

**`oauth_access_token`** — Standard OAuth 2.0 access tokens obtained via authorization code exchange with PKCE. Ops are derived at auth time from the grant's permissions using `deriveDelegatedOpsFromPermissions`.

**`composite_key`** — Server-to-server pattern. The app's `clientSecret` concatenated with a `kronosUserId` separated by `:`. Used by `KronosClient.forUser(kronosUserId)`. No token exchange needed — the server proves it owns the client secret and specifies which user to act on behalf of.

**`client_secret_owner`** — The bare client secret without a user ID. Used for app-level operations like revoking grants. Not scoped to any user.

## OAuth Flow (Authorization Code + PKCE)

```
1. App redirects user to Kronos dashboard:
   GET /oauth/authorize?client_id=...&redirect_uri=...&scope=...&state=...&code_challenge=...

2. User consents on the Kronos dashboard (kronos-nextjs)

3. Dashboard redirects back to app with authorization code:
   GET {redirect_uri}?code=...&state=...

4. App exchanges code for tokens (server-side):
   POST /oauth/token { grant_type: "authorization_code", code, redirect_uri, code_verifier }

5. Response: { access_token, refresh_token, expires_in, kronos_user_id, grant_id, permissions }

6. App refreshes tokens when needed:
   POST /oauth/token { grant_type: "refresh_token", refresh_token }
```

## Permissions

Permissions are requested during OAuth authorization and stored on the grant.

| Permission | Description | Grants access to |
|------------|-------------|------------------|
| `all_memory.read` | Read all user memory | Memory query (unrestricted) |
| `scoped_memory.read` | Read memory through scopes only | Memory query (filtered by scope IDs) |
| `artifacts.read` | Read the artifact surface | Artifact data in queries |
| `observations.read` | Read the observation surface | Observation data in queries |
| `claims.read` | Read the claim surface | Claim data in queries |
| `memory.write` | Ingest new content | `POST /v1/platform/ingest` |
| `costs.read` | View usage and cost data | Cost summary, breakdown, ingest averages |
| `scopes.read` | List and read scopes | `GET /v1/platform/scopes`. Write/delete/refresh are dashboard-only (`scopes.write` via system web grant). |
| `skills.read` | List and read skills | Skills list, read operations |
| `skills.write` | Create, update, delete skills | Skills create, update, delete |
| `automations.read` | List and read triggers | `GET /v1/platform/triggers` |
| `automations.write` | Create, update, delete triggers | Trigger CRUD |
| `mcp.read` | Read MCP server details | `GET /v1/platform/mcp-servers/:id` |
| `mcp.connect` | Connect to MCP server | `POST .../mcp/connect` |
| `llm.proxy` | Route LLM calls through Kronos | `POST /v1/platform/llm/chat/completions` |

### Read Access Modes

`all_memory.read` and `scoped_memory.read` are mutually exclusive. A grant has one of:

- **`all_memory`** — queries search the user's entire memory
- **`scoped_memory`** — queries are restricted to the grant's assigned scope IDs

### Ops vs Permissions

Internally, fine-grained permissions are mapped to coarser **ops** (operation strings) via `deriveDelegatedOpsFromPermissions`. For example, having `scoped_memory.read` + `artifacts.read` grants the `memory.read` op. Delegated browser tokens store their allowed ops directly in the DB row, while access tokens derive ops at authentication time.

### System Web Grant

The Kronos dashboard itself operates as a first-party OAuth app with a **system web grant**. After login, `ensureKronosWebSystemGrant` creates a grant with all permissions and `all_memory` read mode. This grant powers the dashboard's memory assistant and management features.

## Identity Mapping

All user memory is stored under the canonical identity:

```
appId: '__kronos_user_memory__'
tenantUserId: {kronos_user_id}
```

The `getKronosStorageIdentity(kronosUserId)` function maps from the OAuth-level `kronos_user_id` to this storage identity. This decouples the OAuth identity from the storage layer — every third-party app accessing a user's memory resolves to the same underlying storage partition.

## Internal Authentication

Routes between the worker and Mastra use `X-Kronos-Internal-Secret` header validation against the `MASTRA_INTERNAL_SECRET` environment variable. This applies to:

- `/v1/l3-coordinator/*` (DO management)
- `/v1/internal/skills/manage`
- `/v1/platform/internal/dashboard-ingest`
- `/v1/platform/internal/dashboard-query`
- `/v1/platform/internal/ensure-system-web-grant`
- Trigger execution calls from worker → Mastra
