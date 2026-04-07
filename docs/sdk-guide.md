# Kronos SDK Guide

Complete reference for `@gdrl/kronos-lib` — the TypeScript SDK for integrating with Kronos.

## Installation

```bash
pnpm add @gdrl/kronos-lib
```

## Entrypoints

| Import | Contents |
|--------|----------|
| `@gdrl/kronos-lib` | `KronosClient`, `createKronos`, types, errors |
| `@gdrl/kronos-lib/react` | `KronosProvider`, `useKronos`, `KronosConnectButton` |
| `@gdrl/kronos-lib/ai-sdk` | `createKronosAI` (Vercel AI SDK integration) |
| `@gdrl/kronos-lib/defaults` | `KRONOS_DEFAULT_WORKER_URL`, `KRONOS_DEFAULT_MASTRA_URL` |

---

## KronosClient — OAuth App Operations

Create with `createKronos()` or `new KronosClient()`. Used server-side to manage OAuth flows and create user clients.

```ts
import { createKronos } from "@gdrl/kronos-lib";

const kronos = createKronos({
  clientId: process.env.KRONOS_CLIENT_ID!,
  clientSecret: process.env.KRONOS_CLIENT_SECRET!,
  // workerUrl: optional, reads KRONOS_OVERRIDE_WORKER_URL from env
});
```

### Config

```ts
interface KronosClientConfig {
  clientId: string;
  clientSecret: string;
  baseUrl?: string;   // OAuth server URL (defaults to worker URL)
  workerUrl?: string;  // Worker API URL
}
```

URL resolution order: `config.workerUrl` → `process.env.KRONOS_OVERRIDE_WORKER_URL` → `KRONOS_DEFAULT_WORKER_URL`.

### Methods

#### `getAuthorizationUrl(options)`

Build the URL to redirect users to for OAuth consent.

```ts
const url = kronos.getAuthorizationUrl({
  redirectUri: "https://myapp.com/api/kronos/callback",
  scopes: ["memory.write", "scoped_memory.read", "artifacts.read", "mcp.connect"],
  state: opaqueState,
  codeChallenge: pkceChallenge,
  codeChallengeMethod: "S256",
  llmModels: ["openai/gpt-4o", "anthropic/claude-3.5-sonnet"],  // optional model allowlist
});
```

#### `exchangeCode(params)`

Exchange an authorization code for tokens.

```ts
const tokenSet = await kronos.exchangeCode({
  code: callbackParams.get("code")!,
  redirectUri: "https://myapp.com/api/kronos/callback",
  codeVerifier: storedCodeVerifier,
});

// tokenSet: {
//   accessToken, refreshToken, expiresAt, expiresIn,
//   permissions, grantId, kronosUserId, oauthAppId, clientId
// }
```

#### `refreshToken(params)`

Refresh an expired access token.

```ts
const newTokenSet = await kronos.refreshToken({
  refreshToken: stored.refreshToken,
});
```

#### `revoke(params)`

Revoke a grant (and all its tokens).

```ts
await kronos.revoke({ grantId: "..." });
```

#### `forUser(user)`

Create a `KronosUserClient` for server-to-server delegation. Uses the composite key pattern (`clientSecret:kronosUserId`).

```ts
const userClient = kronos.forUser(kronosUserId);
// or
const userClient = kronos.forUser(tokenSet); // picks kronosUserId from tokenSet
```

---

## KronosUserClient — Delegated User Operations

Operates on behalf of a user. Created via `forUser()` on a `KronosClient` instance. The constructor is not publicly exported — always use `forUser()`.

```ts
const userClient = kronos.forUser(kronosUserId);
// or from a token set
const userClient = kronos.forUser(tokenSet);
```

### Top-Level Methods

#### `createDelegatedToken(params?)`

Create a short-lived browser token for client-side use.

```ts
const { token, expiresAt } = await userClient.createDelegatedToken({
  ttlSeconds: 3600,  // optional, max 1 hour
  ops: ["memory.read"],  // optional, restrict to subset of grant ops
});
```

#### `getScratchsheet()`

```ts
const sheet = await userClient.getScratchsheet();
```

---

### grant — Grant Information

```ts
const summary = await userClient.grant.getSummary();
// { grant_id, kronos_user_id, permissions, read_access_mode, scope_ids, app, mcp_server }

const llmUsage = await userClient.grant.getLlmUsage({ months: 3 });
```

---

### memory — Read and Write Memory

```ts
// Query memory
const result = await userClient.memory.query({
  query: "what are my goals for this week?",
  scopeIds: ["scope-uuid"],  // optional, for scoped reads
});
console.log(result.direct_answer);

// Ingest content
const { ingest_id } = await userClient.memory.ingest({
  source_type: "note",
  content: { type: "text", text: "Weekly goal: ship the v2 auth refactor." },
  addToMemory: true,         // default true; false skips the memory pipeline
  priority: "medium",        // "low" | "medium" | "high"
  metadata: { source: "app" },
  idempotencyKey: "optional-dedup-key",  // auto-generated if omitted
});

// Memory stats
const stats = await userClient.memory.getStats();
// { claim_count, observation_count, artifact_count }
```

---

### scopes — Read Scopes (Read-Only)

Scope creation, update, deletion, and refresh are dashboard-only operations (managed via the Kronos dashboard). Client apps can only list and read scopes.

```ts
// List scopes
const { scopes } = await userClient.scopes.list();

// Get scope detail
const scope = await userClient.scopes.get(scopeId);
```

---

### triggers — Automation Triggers

Two creation patterns: NL (natural language) and explicit schedule.

```ts
// NL trigger — Kronos classifies the schedule automatically
const result = await userClient.triggers.create({
  description: "every weekday at 9am UTC",
  webhookUrl: "https://myapp.com/api/webhooks/kronos",
  webhookSecret: process.env.TRIGGER_SECRET!,
  title: "Morning standup prompt",
  actionDescription: "Send a standup prompt",
});

// Explicit scheduled trigger
import type { CronRecurringSpec, CronOneOffSpec } from "@gdrl/kronos-lib";

// Recurring
const { triggerId } = await userClient.triggers.schedule({
  title: "Daily digest",
  type: "cron_recurring",
  spec: { cron: "0 17 * * 1-5" } satisfies CronRecurringSpec,
  webhookUrl: "https://myapp.com/api/webhooks/kronos",
  webhookSecret: process.env.TRIGGER_SECRET!,
  actionDescription: "Send daily digest",
});

// One-off
const { triggerId } = await userClient.triggers.schedule({
  title: "Launch reminder",
  type: "cron_oneoff",
  spec: { scheduled_at: "2026-05-01T09:00:00Z" } satisfies CronOneOffSpec,
  webhookUrl: "https://myapp.com/api/webhooks/kronos",
  webhookSecret: process.env.TRIGGER_SECRET!,
});

// List, get, update, pause, resume, delete
const { triggers } = await userClient.triggers.list();
const trigger = await userClient.triggers.get(triggerId);
await userClient.triggers.update(triggerId, { title: "New title" });
await userClient.triggers.pause(triggerId);
await userClient.triggers.resume(triggerId);
await userClient.triggers.delete(triggerId);

// List executions
const { executions } = await userClient.triggers.listExecutions(triggerId, {
  limit: 20,
  offset: 0,
});
```

#### onTriggered Actions

Triggers can specify what happens when they fire:

```ts
await userClient.triggers.schedule({
  // ...
  onTriggered: { run: "skill", skill_id: "skill-uuid" },
  // or
  onTriggered: { run: "freeform", freeform: "Send a Slack notification" },
});
```

#### Webhook Verification

```ts
import { verifyWebhookSecret } from "@gdrl/kronos-lib";

const isValid = await verifyWebhookSecret(
  request.headers.get("x-kronos-signature")!,
  await request.text(),
  process.env.TRIGGER_SECRET!,
);
```

---

### skills — Skill Management

```ts
// List skills
const { skills } = await userClient.skills.list({ include_internal: false });

// Create
await userClient.skills.create({
  name: "Research Assistant",
  description: "Helps with web research",
  instructions: "You are a research assistant...",
  files: [
    { path: "templates/report.md", type: "template", content: "# Report\n..." },
  ],
  metadata: { category: "productivity" },
});

// Read (modes: "metadata", "instructions", "full", "tree", "files")
const skill = await userClient.skills.read({
  skill_id: skillId,
  mode: "full",
});

// Update
await userClient.skills.update({
  skill_id: skillId,
  patch: {
    name: "Updated name",
    instructions: "New instructions...",
    files: {
      upsert: [{ path: "new-file.md", type: "markdown-file", content: "..." }],
      removePaths: ["old-file.md"],
    },
  },
});

// Delete
await userClient.skills.delete(skillId);

// Context graph (special internal skill)
const graph = await userClient.skills.getContextGraph();
const content = await userClient.skills.readContextGraph({ path: "procedures/daily.md" });
```

---

### mcp — MCP Server Access

```ts
// Connect to the grant's auto-managed MCP server
const { url, access_token } = await userClient.mcp.connect();

// Connect to a specific MCP server
const { url, access_token } = await userClient.mcp.connect(serverId);

// Get server details
const server = await userClient.mcp.getServer(serverId);
```

The returned `url` and `access_token` can be passed to any MCP-compatible client.

---

### llm — LLM Proxy

Route LLM calls through Kronos for usage tracking.

```ts
// Non-streaming
const response = await userClient.llm.chat({
  model: "openai/gpt-4o",
  messages: [{ role: "user", content: "Hello" }],
  temperature: 0.7,
  max_tokens: 1000,
});

// Streaming (async generator)
for await (const chunk of userClient.llm.chatStream({
  model: "anthropic/claude-3.5-sonnet",
  messages: [{ role: "user", content: "Hello" }],
})) {
  process.stdout.write(chunk.choices?.[0]?.delta?.content ?? "");
}

// OpenAI-compatible config (for Vercel AI SDK, Mastra, etc.)
const config = userClient.llm.asOpenAIConfig("openai/gpt-4o", {
  conversationId: threadId,  // optional, groups calls in usage logs
});
// { baseURL, apiKey, model, headers }
```

---

### costs — Usage and Cost Data

```ts
const summary = await userClient.costs.getSummary();
const breakdown = await userClient.costs.getBreakdown({ days: 7 });
const averages = await userClient.costs.getIngestAverages({ allTime: true });
```

---

### wallet — Prepaid Balance

```ts
const { balance } = await userClient.wallet.getBalance();
const { transactions } = await userClient.wallet.getTransactions({ limit: 50 });
```

---

## React Integration

### KronosProvider

Wraps your app to provide delegated token management and auto-refresh.

```tsx
import { KronosProvider, useKronos } from "@gdrl/kronos-lib/react";

function App() {
  return (
    <KronosProvider
      fetchToken={async () => {
        const res = await fetch("/api/kronos-token");
        return res.json(); // { token: string; expiresAt?: string }
      }}
      baseUrl="https://kronos.example.workers.dev"  // optional
    >
      <YourApp />
    </KronosProvider>
  );
}
```

`fetchToken` is called on mount and automatically ~5 minutes before the token expires.

### useKronos Hook

Provides a fully-featured client with built-in state management for all Kronos features.

```tsx
function MemoryPanel() {
  const {
    // Connection
    isConnected,

    // Memory
    memoryStats, memoryStatsLoading, refreshMemoryStats,

    // Triggers
    triggers, triggersLoading, refreshTriggers,
    createNlTrigger, updateTrigger, deleteTrigger,
    getTriggerDetails, listTriggerExecutions,

    // Scopes (read-only — write operations are dashboard-only)
    scopes, scopesLoading, refreshScopes,

    // Costs
    costSummary, costBreakdown, costUsageIngestAverages,
    refreshCostSummary, refreshCostBreakdown,

    // LLM
    llmChat, llmChatStream,
    grantLlmUsage, refreshGrantLlmUsage,

    // Skills
    skills, skillsLoading,
    createSkill, updateSkill, deleteSkill,
    getContextGraph, readContextGraph,

    // MCP
    getMCPServer, connectMCPServer,

    // Wallet
    walletBalance, refreshWalletBalance, getWalletTransactions,
  } = useKronos();

  if (!isConnected) return <p>Not connected</p>;
  return <pre>{JSON.stringify(memoryStats, null, 2)}</pre>;
}
```

### KronosConnectButton

Drop-in OAuth connect button.

```tsx
import { KronosConnectButton } from "@gdrl/kronos-lib/react";

<KronosConnectButton
  connectUrl="/api/kronos/connect"
  connected={false}
  onClick={() => window.location.assign("/api/kronos/connect")}
/>
```

---

## AI SDK Integration

Use Kronos as a model provider with Vercel AI SDK.

```ts
import { createKronosAI } from "@gdrl/kronos-lib/ai-sdk";
import { ToolLoopAgent, stepCountIs } from "ai";

const { kronos } = createKronosAI({
  clientSecret: process.env.KRONOS_SYSTEM_WEB_CLIENT_SECRET!,
  kronosUserId: currentUserId,  // optional, for user-scoped billing
});

const agent = new ToolLoopAgent({
  model: kronos("openai/gpt-5-mini"),
  stopWhen: stepCountIs(8),
});
```

When `kronosUserId` is provided, LLM usage is billed to that user's wallet. Otherwise it bills the developer account tied to the client secret.

---

## Error Handling

All API errors throw typed exceptions:

```ts
import {
  KronosBadRequestError,    // 400
  KronosUnauthorizedError,  // 401
  KronosForbiddenError,     // 403
  KronosNotFoundError,      // 404
  KronosServerError,        // 500+
} from "@gdrl/kronos-lib";

try {
  await userClient.triggers.get(triggerId);
} catch (err) {
  if (err instanceof KronosNotFoundError) {
    // trigger doesn't exist
  }
  if (err instanceof KronosUnauthorizedError) {
    // token expired or grant revoked
  }
}
```

---

## Environment Variables

The SDK reads these environment variables for URL resolution:

| Variable | Purpose |
|----------|---------|
| `KRONOS_OVERRIDE_WORKER_URL` | Override the worker API URL |
| `KRONOS_OVERRIDE_BASE_URL` | Override the OAuth base URL |

If not set, defaults to the built-in production URLs.
