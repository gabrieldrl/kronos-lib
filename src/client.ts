import type {
  KronosClientConfig,
  IngestRequest,
  IngestResponse,
  IngestStatusResponse,
  CreateMCPServerRequest,
  CreateMCPServerResponse,
  RotateMCPServerTokenResponse,
  QueryRequest,
  QueryResponse,
  CreateCollectionRequest,
  CreateCollectionResponse,
  RefreshCollectionsRequest,
  RefreshCollectionsResponse,
  CreateTriggerRequest,
  CreateTriggerResponse,
  ListTriggersResponse,
  CollectionSpec,
  UpdateTriggerRequest,
  UpdateTriggerResponse,
} from './types';
import {
  KronosError,
  KronosBadRequestError,
  KronosUnauthorizedError,
  KronosForbiddenError,
  KronosNotFoundError,
  KronosServerError,
} from './errors';
import { generateIdempotencyKey } from './utils';

// Service URLs are hardcoded in the library - users cannot configure these
// These are YOUR backend services that power the library
// These are replaced at BUILD TIME by tsup.config.ts reading from .env file
// Defaults shown below - override via .env file in kronos-lib directory
const WORKER_URL = process.env.KRONOS_WORKER_URL || 'https://api.kronos.ai';
const MASTRA_URL = process.env.KRONOS_MASTRA_URL || 'https://mastra.kronos.ai';

export class KronosClient {
  private readonly workerUrl: string;
  private readonly mastraUrl: string;
  private readonly apiKey: string;
  private readonly appId: string;

  constructor(config: KronosClientConfig) {
    // Validate required constructor parameters
    if (!config.apiKey) {
      throw new Error('KronosClient: apiKey is required in constructor');
    }
    
    if (!config.appId) {
      throw new Error('KronosClient: appId is required in constructor');
    }
    
    // Service URLs are hardcoded - users cannot change these
    // They are YOUR backend services, set at library build time
    this.workerUrl = WORKER_URL.replace(/\/$/, '');
    this.mastraUrl = MASTRA_URL.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.appId = config.appId;
    
    console.log('[KronosClient] ✅ KronosClient initialized:', {
      appId: this.appId,
      workerUrl: this.workerUrl,
      mastraUrl: this.mastraUrl,
      hasApiKey: !!this.apiKey,
    });
    
    // Perform async health check (fire and forget)
    this.healthCheck().catch(() => {
      // Health check failed, but don't block initialization
    });
  }
  
  /**
   * Perform a health check to verify the client can connect to the Kronos worker
   * This is called automatically during initialization
   */
  private async healthCheck(): Promise<void> {
    try {
      const response = await fetch(`${this.workerUrl}/health`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      if (response.ok) {
        const data = await response.json();
        if (data.status === 'ok') {
          console.log('[KronosClient] ✅ Health check passed - Client is connected and working');
        } else {
          console.warn('[KronosClient] ⚠️  Health check returned unexpected status:', data);
        }
      } else {
        console.warn(`[KronosClient] ⚠️  Health check failed with status ${response.status}. Client may not be working correctly.`);
      }
    } catch (error: any) {
      console.warn('[KronosClient] ⚠️  Health check failed - Unable to connect to Kronos worker:', error.message);
      console.warn('[KronosClient] Please verify that:');
      console.warn('[KronosClient]   1. The worker URL is correct:', this.workerUrl);
      console.warn('[KronosClient]   2. The worker is running and accessible');
      console.warn('[KronosClient]   3. Network connectivity is available');
    }
  }

  // ---------------------------------------------------------------------------
  // Worker request helper (uses Bearer auth)
  // ---------------------------------------------------------------------------
  private async workerFetch<T>(
    path: string,
    options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; json?: object; idempotencyKey?: string } = {}
  ): Promise<T> {
    const { json, idempotencyKey, method } = options;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const res = await fetch(`${this.workerUrl}${path}`, {
      method: method ?? (json ? 'POST' : 'GET'),
      headers,
      body: json ? JSON.stringify(json) : undefined,
    });
    return this.handleResponse<T>(res);
  }

  // ---------------------------------------------------------------------------
  // Mastra request helper (no Bearer auth per current API)
  // ---------------------------------------------------------------------------
  private async mastraFetch<T>(
    path: string,
    options: { method?: 'GET' | 'POST'; json?: object } = {}
  ): Promise<T> {
    const { json, method } = options;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const res = await fetch(`${this.mastraUrl}${path}`, {
      method: method ?? (json ? 'POST' : 'GET'),
      headers,
      body: json ? JSON.stringify(json) : undefined,
    });
    return this.handleResponse<T>(res);
  }

  private async handleResponse<T>(res: Response): Promise<T> {
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }

    if (!res.ok) {
      const errBody = body as { error?: string } | null;
      const message = (errBody && typeof errBody.error === 'string')
        ? errBody.error
        : `Request failed with status ${res.status}`;

      switch (res.status) {
        case 400:
          throw new KronosBadRequestError(message, body);
        case 401:
          throw new KronosUnauthorizedError(message, body);
        case 403:
          throw new KronosForbiddenError(message, body);
        case 404:
          throw new KronosNotFoundError(message, body);
        default:
          if (res.status >= 500) {
            throw new KronosServerError(message, res.status, body);
          }
          throw new KronosError(message, res.status, undefined, body);
      }
    }

    return (body ?? null) as T;
  }

  // ---------------------------------------------------------------------------
  // Ingest API
  // ---------------------------------------------------------------------------

  /**
   * Submit a document for ingestion.
   * @param params - source_type, content, optional metadata and idempotencyKey
   * @returns ingest_id
   */
  async ingest(params: {
    tenant_user_id: string;
    source_type: string;
    content: { type: 'text'; text: string };
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<IngestResponse> {
    const idempotencyKey = params.idempotencyKey ?? generateIdempotencyKey();
    const body: IngestRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      source_type: params.source_type,
      content: params.content,
      metadata: params.metadata,
    };
    return this.workerFetch<IngestResponse>('/v1/ingest', {
      method: 'POST',
      json: body,
      idempotencyKey,
    });
  }

  /**
   * Get the status of an ingest.
   */
  async getIngestStatus(ingestId: string): Promise<IngestStatusResponse> {
    return this.workerFetch<IngestStatusResponse>(`/v1/ingest/${ingestId}`, {
      method: 'GET',
    });
  }

  // ---------------------------------------------------------------------------
  // MCP Server API
  // ---------------------------------------------------------------------------

  /**
   * Create an MCP server scoped to the given collections.
   * The token is returned only on create; store it securely.
   * The url in the response is the full Worker URL to the MCP endpoint.
   */
  async createMCPServer(params: {
    tenant_user_id: string;
    name: string;
    collection_ids: string[];
    description?: string;
  }): Promise<CreateMCPServerResponse> {
    const body: CreateMCPServerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      collection_ids: params.collection_ids,
      name: params.name,
      description: params.description,
    };
    const res = await this.workerFetch<{
      mcp_server_id: string;
      token: string;
      url: string;
    }>('/v1/mcp-servers', { method: 'POST', json: body });
    return {
      mcp_server_id: res.mcp_server_id,
      token: res.token,
      url: res.url.startsWith('http') ? res.url : `${this.workerUrl}${res.url}`,
    };
  }

  /**
   * Rotate the token for an MCP server. The new token is returned only on rotate.
   */
  async rotateMCPServerToken(params: {
    tenant_user_id: string;
    serverId: string;
  }): Promise<RotateMCPServerTokenResponse> {
    return this.workerFetch<RotateMCPServerTokenResponse>(
      `/v1/mcp-servers/${params.serverId}/rotate-token`,
      {
        method: 'POST',
        json: { app_id: this.appId, tenant_user_id: params.tenant_user_id },
      }
    );
  }

  // ---------------------------------------------------------------------------
  // Query API (Mastra)
  // ---------------------------------------------------------------------------

  /**
   * Query the knowledge graph. Returns episodes, entities, attributes, and an optional direct answer.
   */
  async query(params: {
    tenant_user_id: string;
    query: string;
    collection_ids: string[];
  }): Promise<QueryResponse> {
    const body: QueryRequest = {
      query: params.query,
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      collection_ids: params.collection_ids,
    };
    return this.mastraFetch<QueryResponse>('/v1/query', { method: 'POST', json: body });
  }

  // ---------------------------------------------------------------------------
  // Collections API (Mastra)
  // ---------------------------------------------------------------------------

  /**
   * Create a collection. A backfill job runs asynchronously to populate it.
   * If spec.allowed_source_types is omitted, it defaults to ['all'].
   */
  async createCollection(params: {
    tenant_user_id: string;
    spec: CollectionSpec;
    created_by: string;
    description?: string;
  }): Promise<CreateCollectionResponse> {
    const spec = {
      ...params.spec,
      allowed_source_types: params.spec.allowed_source_types ?? ['all'],
    };
    const body: CreateCollectionRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      spec,
      created_by: params.created_by,
      description: params.description,
    };
    return this.mastraFetch<CreateCollectionResponse>('/v1/collections', {
      method: 'POST',
      json: body,
    });
  }

  /**
   * Refresh collection membership for the given episodes. Runs asynchronously.
   */
  async refreshCollections(params: {
    tenant_user_id: string;
    episode_ids: string[];
    mode?: 'new_episodes_only';
  }): Promise<RefreshCollectionsResponse> {
    const body: RefreshCollectionsRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      episode_ids: params.episode_ids,
      mode: params.mode ?? 'new_episodes_only',
    };
    return this.mastraFetch<RefreshCollectionsResponse>('/v1/collections/refresh', {
      method: 'POST',
      json: body,
    });
  }

  // ---------------------------------------------------------------------------
  // Webhook Verification API (Worker)
  // ---------------------------------------------------------------------------

  /**
   * Verify a webhook secret for a trigger.
   * This method calls the Kronos worker API to verify the webhook secret.
   * 
   * @param params - app_id, tenant_user_id, trigger_id and received_secret to verify
   * @returns true if secret is valid, false otherwise
   */
  async verifyWebhookSecret(params: {
    tenant_user_id: string;
    trigger_id: string;
    received_secret: string;
  }): Promise<boolean> {
    const body = {
      trigger_id: params.trigger_id,
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      received_secret: params.received_secret,
    };
    
    try {
      const response = await this.workerFetch<{ valid: boolean }>('/v1/triggers/verify-webhook', {
        method: 'POST',
        json: body,
      });
      
      return response.valid;
    } catch (error: any) {
      // If verification fails (e.g., trigger not found), return false
      console.error('[KronosClient] Webhook verification error:', error);
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Trigger Management API (Worker)
  // ---------------------------------------------------------------------------

  /**
   * List triggers for a tenant user.
   */
  async listTriggers(params: {
    tenant_user_id: string;
  }): Promise<ListTriggersResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    });
    
    return this.workerFetch<ListTriggersResponse>(`/v1/triggers?${query.toString()}`, {
      method: 'GET',
    });
  }

  /**
   * Create a trigger.
   * Supports NL creation (trigger_description) or manual creation (trigger_type/trigger_spec).
   *
   * @returns CreateTriggerResponse (accepted for NL, trigger_id for manual)
   */
  async createTrigger(params: {
    tenant_user_id: string;
    webhook_url: string;
    webhook_secret: string;
    action_description?: string;
    trigger_description?: string;
    trigger_type?: CreateTriggerRequest['trigger_type'];
    trigger_spec?: CreateTriggerRequest['trigger_spec'];
    next_run_at?: string;
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<CreateTriggerResponse> {
    const body: CreateTriggerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      webhook_url: params.webhook_url,
      webhook_secret: params.webhook_secret,
      action_description: params.action_description,
      trigger_description: params.trigger_description,
      trigger_type: params.trigger_type,
      trigger_spec: params.trigger_spec,
      next_run_at: params.next_run_at,
      metadata: params.metadata,
    };

    return this.workerFetch<CreateTriggerResponse>('/v1/triggers', {
      method: 'POST',
      json: body,
      idempotencyKey: params.idempotencyKey,
    });
  }

  /**
   * Update a trigger.
   * Updates the webhook_url, action_description, status, or metadata of an existing trigger.
   * 
   * @param params - app_id, tenant_user_id, trigger_id and fields to update
   * @returns UpdateTriggerResponse with success status
   */
  async updateTrigger(params: {
    tenant_user_id: string;
    trigger_id: string;
    webhook_url?: string;
    action_description?: string;
    status?: string;
    metadata?: Record<string, unknown>;
  }): Promise<UpdateTriggerResponse> {
    const body: UpdateTriggerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      webhook_url: params.webhook_url,
      action_description: params.action_description,
      status: params.status,
      metadata: params.metadata,
    };
    
    return this.workerFetch<UpdateTriggerResponse>(`/v1/triggers/${params.trigger_id}`, {
      method: 'PUT',
      json: body,
    });
  }
}
