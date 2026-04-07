# kronos-lib

OAuth-first TypeScript SDK for Kronos.

- `KronosClient` — OAuth URL creation, code exchange, token refresh, revoke, `forUser()` for delegated operations
- `kronos.forUser(userId)` — delegated memory, triggers, scopes (read-only), costs, MCP, and LLM proxy
- `KronosProvider` + `useKronos()` — React surface over delegated browser tokens
- `KronosConnectButton` — drop-in "Connect to Kronos" button component

## Install

```bash
pnpm add @gdrl/kronos-lib
```

## Setup

```ts
import { createKronos } from "@gdrl/kronos-lib";

const kronos = createKronos({
  clientId: process.env.KRONOS_CLIENT_ID!,
  clientSecret: process.env.KRONOS_CLIENT_SECRET!,
  // workerUrl is optional — reads KRONOS_OVERRIDE_WORKER_URL from env
});
```

## OAuth flow

```ts
// 1. Build the authorization URL and redirect the user
const authUrl = kronos.getAuthorizationUrl({
  redirectUri: "https://yourapp.com/api/kronos/callback",
  scopes: ["memory.write", "all_memory.read", "mcp.connect", "llm.proxy"],
  state: "opaque-state",
  codeChallenge: pkceChallenge,
});

// 2. After redirect, exchange the code for tokens
const tokenSet = await kronos.exchangeCode({
  code: searchParams.get("code")!,
  redirectUri: "https://yourapp.com/api/kronos/callback",
  codeVerifier,
});

// 3. Create a user client bound to these tokens
const userClient = kronos.forUser(tokenSet);
```

## Memory

```ts
// Query memory
const result = await userClient.memory.query({ query: "what are my goals for this week?" });
console.log(result.direct_answer);

// Ingest content
await userClient.memory.ingest({
  source_type: "note",
  content: { type: "text", text: "Weekly goal: ship the v2 auth refactor." },
  addToMemory: true,
});

// Stats
const stats = await userClient.memory.getStats();
```

## Triggers

Triggers fire a webhook when a condition is met. There are two ways to create one.

### NL trigger — describe the schedule in plain English

Kronos classifies the schedule automatically using its LLM pipeline.

```ts
const result = await userClient.triggers.create({
  description: "every weekday at 9am UTC",
  webhookUrl: "https://yourapp.com/api/webhooks/kronos-trigger",
  webhookSecret: process.env.TRIGGER_WEBHOOK_SECRET!,
  title: "Morning standup prompt",
  actionDescription: "Send a standup prompt to the team Slack channel",
});

console.log(result.triggerId); // may be undefined while classification is async
```

### Scheduled trigger — explicit type and spec

Use `schedule()` when you know exactly what you want.

```ts
import type { CronRecurringSpec, CronOneOffSpec } from "@gdrl/kronos-lib";

// Recurring — 5-field UTC cron
const { triggerId } = await userClient.triggers.schedule({
  title: "Daily digest",
  type: "cron_recurring",
  spec: { cron: "0 17 * * 1-5" } satisfies CronRecurringSpec, // weekdays at 5pm UTC
  webhookUrl: "https://yourapp.com/api/webhooks/kronos-trigger",
  webhookSecret: process.env.TRIGGER_WEBHOOK_SECRET!,
  actionDescription: "Send the user their daily activity digest",
});

// One-off — fire once at a specific time
const { triggerId: oneOffId } = await userClient.triggers.schedule({
  title: "Product launch reminder",
  type: "cron_oneoff",
  spec: { scheduled_at: "2026-05-01T09:00:00Z" } satisfies CronOneOffSpec,
  webhookUrl: "https://yourapp.com/api/webhooks/kronos-trigger",
  webhookSecret: process.env.TRIGGER_WEBHOOK_SECRET!,
});
```

### List, inspect, and manage

```ts
// List all triggers
const { triggers } = await userClient.triggers.list();

// Get a specific trigger with execution history
const trigger = await userClient.triggers.get(triggerId);
console.log(trigger.status, trigger.next_run_at, trigger.execution_counts);

// Update title or action
await userClient.triggers.update(triggerId, {
  title: "Updated title",
  actionDescription: "New action text",
});

// Pause and resume without deleting
await userClient.triggers.pause(triggerId);
await userClient.triggers.resume(triggerId);

// Delete
await userClient.triggers.delete(triggerId);

// List recent executions
const { executions } = await userClient.triggers.listExecutions(triggerId, {
  limit: 20,
  offset: 0,
});
```

### Verifying trigger webhook payloads

```ts
import { verifyWebhookSecret } from "@gdrl/kronos-lib";

// In your webhook handler:
const isValid = await verifyWebhookSecret(
  request.headers.get("x-kronos-signature")!,
  await request.text(),
  process.env.TRIGGER_WEBHOOK_SECRET!,
);
if (!isValid) return new Response("Unauthorized", { status: 401 });
```

## MCP server

```ts
// Get a grant-scoped MCP server URL and token
const { url, access_token } = await userClient.mcp.connect();
// Drop url + access_token into any MCP-compatible client
```

## LLM proxy

Route LLM calls through Kronos for usage tracking and spend limits.

```ts
// OpenAI-compatible config — works with Vercel AI SDK, Mastra, and any OpenAI client
const config = userClient.llm.asOpenAIConfig("anthropic/claude-3.5-sonnet");
// { baseURL, apiKey, model }

// Pass a conversationId to group related calls in the logs UI
const config = userClient.llm.asOpenAIConfig("google/gemini-2.0-flash", {
  conversationId: threadId,
});
```

### AI SDK provider-style model

Use `@gdrl/kronos-lib/ai-sdk` so app code can pass `kronos("model-id")` directly.

```ts
import { createKronosAI } from "@gdrl/kronos-lib/ai-sdk";
import { ToolLoopAgent, stepCountIs } from "ai";

const { kronos } = createKronosAI({
  clientSecret: process.env.KRONOS_SYSTEM_WEB_CLIENT_SECRET!,
  // Optional: user-scoped billing if provided.
  // Omit to bill the developer account tied to this client secret.
  kronosUserId: currentUserId,
});

const agent = new ToolLoopAgent({
  model: kronos("openai/gpt-5-mini"),
  stopWhen: stepCountIs(8),
});
```

## Scopes (Read-Only)

Scope management (create, update, delete, refresh) is handled through the Kronos dashboard. Client apps can list and read scopes.

```ts
const { scopes } = await userClient.scopes.list();
const scope = await userClient.scopes.get(scopeId);
```

## React

```tsx
import { KronosProvider, useKronos, KronosConnectButton } from "@gdrl/kronos-lib/react";

// Wrap your app
function App() {
  return (
    <KronosProvider
      fetchToken={async () => {
        const res = await fetch("/api/kronos-token");
        return res.json(); // { token: string; expiresAt?: string }
      }}
    >
      <Panel />
    </KronosProvider>
  );
}

// Consume in any child component
function Panel() {
  const { triggers, scopes, isConnected, refreshTriggers } = useKronos();
  return <pre>{JSON.stringify(triggers, null, 2)}</pre>;
}

// "Connect to Kronos" button — renders as <a href={connectUrl}>
function ConnectSection() {
  return <KronosConnectButton connectUrl="/api/kronos/connect" />;
}
```

## Permissions

| Permission | Description |
|---|---|
| `all_memory.read` | Read all memory (mutually exclusive with `scoped_memory.read`) |
| `scoped_memory.read` | Read memory through scopes only |
| `artifacts.read` | Read artifact surface |
| `observations.read` | Read observations surface |
| `claims.read` | Read claims surface |
| `memory.write` | Ingest new content |
| `costs.read` | Read usage and cost data |
| `scopes.read` | List and read scopes |
| `automations.read` | List and read triggers |
| `automations.write` | Create, update, delete triggers |
| `mcp.read` | Read MCP server details |
| `mcp.connect` | Connect to MCP server and get an access token |
| `llm.proxy` | Route LLM calls through Kronos proxy |

## Errors

```ts
import { KronosUnauthorizedError, KronosNotFoundError } from "@gdrl/kronos-lib";

try {
  await userClient.triggers.get(triggerId);
} catch (err) {
  if (err instanceof KronosNotFoundError) {
    // handle 404
  }
}
```

All typed errors: `KronosBadRequestError`, `KronosUnauthorizedError`, `KronosForbiddenError`, `KronosNotFoundError`, `KronosServerError`.

## Requirements

- Node 18+ or a modern browser with `fetch`
- React 18+ if using the `react` subpath
