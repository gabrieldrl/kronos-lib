# kronos-lib

Lightweight TypeScript SDK for the [Kronos Knowledge Graph](https://github.com/your-org/kronos) API. Use it from Next.js, Node.js, or any JavaScript environment with `fetch` (Node 18+, browsers).

## Installation

```bash
npm install kronos-lib
# or
pnpm add kronos-lib
# or
yarn add kronos-lib
```

## Quick Start

```typescript
import { KronosClient } from 'kronos-lib';

const client = new KronosClient({
  workerUrl: 'https://your-worker.workers.dev',
  mastraUrl: 'https://your-mastra-server.com',
  apiKey: 'your-app-api-key',
  appId: 'your-app-id',
  tenantUserId: 'user-123',
});

// Ingest a document
const { ingest_id } = await client.ingest({
  source_type: 'email',
  content: { type: 'text', text: 'Document content...' },
  metadata: { sender: 'user@example.com' },
});

// Check ingest status
const status = await client.getIngestStatus(ingest_id);

// Create an MCP server (token returned only on create)
const mcp = await client.createMCPServer({
  name: 'My MCP Server',
  collection_ids: ['col-1', 'col-2'],
  description: 'Optional description',
});
// mcp.url is the full MCP endpoint; mcp.token is the Bearer token for MCP clients.

// Query the knowledge graph
const results = await client.query({
  query: 'What happened in Tokyo?',
  collection_ids: ['col-1', 'col-2'],
});
// results.episodes, results.entities, results.attributes, results.direct_answer

// Create a collection
const collection = await client.createCollection({
  spec: {
    name: 'Work Emails',
    include_query: 'work OR project',
    scope: 'episode',
    match_mode: 'broad',
  },
  created_by: 'user-123',
});
// collection.collection_id, collection.backfill_job_id

// Refresh collections for new episodes
await client.refreshCollections({ episode_ids: ['ep-1', 'ep-2'] });
```

## Configuration

| Option        | Description                                                                 |
|---------------|-----------------------------------------------------------------------------|
| `workerUrl`   | Base URL of the Cloudflare Worker (ingest, MCP server create/rotate).      |
| `mastraUrl`   | Base URL of the Mastra server (query, collections).                         |
| `apiKey`      | App API key; used as `Authorization: Bearer` for Worker endpoints.         |
| `appId`       | App ID; injected into Worker and Mastra request bodies.                     |
| `tenantUserId`| Tenant/user ID; injected into request bodies.                               |

## API Overview

### Ingest (Worker)

- **`ingest(params)`** – Submit a document. Requires `source_type` and `content: { type: 'text', text }`. Optional: `metadata`, `idempotencyKey`. If `idempotencyKey` is omitted, one is generated. Returns `{ ingest_id }`.
- **`getIngestStatus(ingestId)`** – Get status and progress of an ingest.

### MCP Servers (Worker)

- **`createMCPServer(params)`** – Create an MCP server. Requires `name`, `collection_ids`. Optional: `description`. Returns `{ mcp_server_id, token, url }`. The `token` is shown only on create; the `url` is the full MCP endpoint.
- **`rotateMCPServerToken(serverId)`** – Rotate the MCP server token. Returns `{ token }` (only on rotate).

### Query (Mastra)

- **`query(params)`** – Query the graph. Requires `query`, `collection_ids`. Returns `{ episodes, entities, attributes, direct_answer? }`.

### Collections (Mastra)

- **`createCollection(params)`** – Create a collection. Requires `spec` (e.g. `name`, `include_query`, `scope`, `match_mode`), `created_by`. Optional: `description`. Returns `{ collection_id, backfill_job_id }`.
- **`refreshCollections(params)`** – Refresh collection membership for `episode_ids`. Optional: `mode` (default `'new_episodes_only'`). Returns `{ accepted: true }`.

## Idempotency

For `ingest`, the Worker requires an `Idempotency-Key` header. You can pass `idempotencyKey` in the options; if omitted, the SDK generates one. For true idempotency (e.g. retries), pass a stable key (e.g. hash of `source_type` + `content.text` or your own id).

## Error Handling

The SDK throws typed errors for HTTP failures:

- `KronosBadRequestError` (400)
- `KronosUnauthorizedError` (401)
- `KronosForbiddenError` (403)
- `KronosNotFoundError` (404)
- `KronosServerError` (5xx)
- `KronosError` (other)

All extend `KronosError` and include `status`, `code`, and `body` when available.

```typescript
import { KronosClient, KronosNotFoundError } from 'kronos-lib';

try {
  await client.getIngestStatus('missing-id');
} catch (e) {
  if (e instanceof KronosNotFoundError) {
    console.log('Ingest not found:', e.body);
  }
  throw e;
}
```

## Types

All request/response types are exported:

- `IngestRequest`, `IngestResponse`, `IngestStatusResponse`
- `CreateMCPServerRequest`, `CreateMCPServerResponse`
- `RotateMCPServerTokenRequest`, `RotateMCPServerTokenResponse`
- `QueryRequest`, `QueryResponse`, `EpisodeResult`, `EntityResult`, `AttributeResult`
- `CollectionSpec`, `CreateCollectionRequest`, `CreateCollectionResponse`
- `RefreshCollectionsRequest`, `RefreshCollectionsResponse`
- `KronosClientConfig`

## Requirements

- Node.js 18+ or a modern browser (uses global `fetch`)
- TypeScript 4.7+ recommended for types

## License

MIT
