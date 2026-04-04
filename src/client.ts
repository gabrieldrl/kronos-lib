import type {
  KronosClientConfig,
  IngestRequest,
  IngestResponse,
  IngestStatusResponse,
  CreateMCPServerRequest,
  CreateMCPServerResponse,
  UpdateMCPServerRequest,
  ListMCPServersResponse,
  GetMCPServerResponse,
  ConnectMCPServerRequest,
  ConnectMCPServerResponse,
  RotateMCPServerTokenResponse,
  MemoryStatsResponse,
  CostSummaryResponse,
  CostBreakdownResponse,
  CostUsageIngestAveragesResponse,
  GetBillingUsageWebhookResponse,
  ConfigureBillingUsageWebhookResponse,
  DeleteBillingUsageWebhookResponse,
  ScratchsheetResponse,
  ListScopesResponse,
  GetScopeResponse,
  CreateScopeRequest,
  CreateScopeResponse,
  RefreshScopeResponse,
  UpdateScopeResponse,
  CreateTriggerRequest,
  CreateTriggerResponse,
  CreateFrontendTokenResponse,
  ListTriggersResponse,
  ListTriggerExecutionsResponse,
  ScopeSpec,
  UpdateTriggerRequest,
  UpdateTriggerResponse,
  DeleteTriggerResponse,
  TriggerDetailsRecord,
  SkillManageParams,
  SkillManageResponse,
  ContextGraphSummaryResponse,
  ContextGraphReadResponse,
  ContextGraphProcedureSummary,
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
import {
  KronosWebhookError,
  KRONOS_WEBHOOK_EVENT_TYPE_HEADER,
  KRONOS_WEBHOOK_SIGNATURE_HEADER,
  KRONOS_WEBHOOK_TIMESTAMP_HEADER,
} from './webhook-verification';
import {
  KRONOS_DEFAULT_MASTRA_URL,
  KRONOS_DEFAULT_WORKER_URL,
} from './defaults';

const DEFAULT_WORKER_URL = KRONOS_DEFAULT_WORKER_URL;
const DEFAULT_MASTRA_URL = KRONOS_DEFAULT_MASTRA_URL;
const INTERNAL_CONTEXT_GRAPH_SKILL_NAME = '__internal_context_graph__';

function resolveKronosBaseUrl(
  configValue: string | undefined,
  overrideEnv: string | undefined,
  fallback: string
): string {
  const fromConfig = configValue?.trim();
  if (fromConfig) return fromConfig.replace(/\/$/, '');
  const fromEnv = overrideEnv?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  return fallback.replace(/\/$/, '');
}

export class KronosClient {
  private readonly workerUrl: string;
  private readonly mastraUrl: string;
  private readonly apiKey: string;
  private readonly appId: string;

  constructor(config: KronosClientConfig) {
    if (!config.apiKey) {
      throw new Error('KronosClient: apiKey is required in constructor');
    }
    if (!config.appId) {
      throw new Error('KronosClient: appId is required in constructor');
    }
    this.workerUrl = resolveKronosBaseUrl(
      config.workerUrl,
      process.env.KRONOS_OVERRIDE_WORKER_URL,
      DEFAULT_WORKER_URL
    );
    this.mastraUrl = resolveKronosBaseUrl(
      config.mastraUrl,
      process.env.KRONOS_OVERRIDE_MASTRA_URL,
      DEFAULT_MASTRA_URL
    );
    this.apiKey = config.apiKey;
    this.appId = config.appId;

    const workerOverride = this.workerUrl !== DEFAULT_WORKER_URL;
    const mastraOverride = this.mastraUrl !== DEFAULT_MASTRA_URL;
    if (workerOverride || mastraOverride) {
      console.log('[KronosClient] URL overrides in use:', {
        workerUrl: this.workerUrl,
        mastraUrl: this.mastraUrl,
      });
    }

    console.log('[KronosClient] ✅ KronosClient initialized:', {
      appId: this.appId,
      workerUrl: this.workerUrl,
      mastraUrl: this.mastraUrl,
      hasApiKey: !!this.apiKey,
    });

    void this.verifyWorkerHealth().catch(() => {
      // Health check failed, but don't block initialization
    });
  }

  /**
   * `GET ${workerUrl}/health` — logs result and returns whether the worker reported `status: ok`.
   * Also invoked automatically once after construction (fire-and-forget).
   */
  async verifyWorkerHealth(): Promise<boolean> {
    try {
      const response = await fetch(`${this.workerUrl}/health`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (response.ok) {
        const data = (await response.json()) as { status?: string };
        if (data.status === 'ok') {
          console.log('[KronosClient] ✅ Health check passed - Client is connected and working');
          return true;
        }
        console.warn('[KronosClient] ⚠️  Health check returned unexpected status:', data);
        return false;
      }
      console.warn(
        `[KronosClient] ⚠️  Health check failed with status ${response.status}. Client may not be working correctly.`
      );
      return false;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn('[KronosClient] ⚠️  Health check failed - Unable to connect to Kronos worker:', message);
      console.warn('[KronosClient] Please verify that:');
      console.warn('[KronosClient]   1. The worker URL is correct:', this.workerUrl);
      console.warn('[KronosClient]   2. The worker is running and accessible');
      console.warn('[KronosClient]   3. Network connectivity is available');
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Worker request helper (uses Bearer auth)
  // ---------------------------------------------------------------------------
  private async workerFetch<T>(
    path: string,
    options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; json?: object; idempotencyKey?: string } = {}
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
   * @param params - source_type, content, optional metadata, addToMemory, and idempotencyKey
   * @returns ingest_id
   */
  async ingest(params: {
    tenant_user_id: string;
    source_type: string;
    priority?: 'low' | 'medium' | 'high';
    addToMemory?: boolean;
    content: { type: 'text'; text: string };
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<IngestResponse> {
    const idempotencyKey = params.idempotencyKey ?? generateIdempotencyKey();
    const body: IngestRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      source_type: params.source_type,
      priority: params.priority,
      addToMemory: params.addToMemory,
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
   * Create an MCP server scoped to the given scopes.
   * Use connectMCPServer() to get a short-lived access token for MCP auth.
   */
  async createMCPServer(params: {
    tenant_user_id: string;
    name: string;
    /** Omit or pass [] for all-memory access. */
    scope_ids?: string[] | null;
    description?: string;
    options?: {
      /** Expose `search_skills` and `read_skill`. Defaults to true. */
      exposeSkillsTool?: boolean;
      /** Expose the read-only `context_graph` tool. Defaults to false. */
      exposeContextGraphTool?: boolean;
    };
  }): Promise<CreateMCPServerResponse> {
    const body: CreateMCPServerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      scope_ids: params.scope_ids ?? [],
      name: params.name,
      description: params.description,
      options: {
        exposeSkillsTool: params.options?.exposeSkillsTool ?? true,
        exposeContextGraphTool: params.options?.exposeContextGraphTool ?? false,
      },
    };
    const res = await this.workerFetch<{
      mcp_server_id: string;
      url: string;
      status: 'active' | 'disabled';
      name: string;
      description: string | null;
      scope_ids: string[];
      tool_capabilities: { skills: boolean; context_graph: boolean };
    }>('/v1/mcp-servers', { method: 'POST', json: body });
    return {
      mcp_server_id: res.mcp_server_id,
      url: res.url.startsWith('http') ? res.url : `${this.workerUrl}${res.url}`,
      status: res.status,
      name: res.name,
      description: res.description,
      scope_ids: res.scope_ids,
      tool_capabilities: res.tool_capabilities ?? {
        skills: true,
        context_graph: false,
      },
    };
  }

  /**
   * List MCP servers for a user. Returns metadata only (no token).
   */
  async listMCPServers(params: {
    tenant_user_id: string;
  }): Promise<ListMCPServersResponse> {
    const path = `/v1/mcp-servers?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<ListMCPServersResponse>(path, { method: 'GET' });
  }

  /**
   * Get MCP server details for a user by server ID. Returns metadata only (no token).
   */
  async getMCPServer(params: {
    tenant_user_id: string;
    serverId: string;
  }): Promise<GetMCPServerResponse> {
    const path = `/v1/mcp-servers/${params.serverId}?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<GetMCPServerResponse>(path, { method: 'GET' });
  }

  async updateMCPServer(params: {
    tenant_user_id: string;
    serverId: string;
    tool_capabilities: {
      skills: boolean;
      context_graph: boolean;
    };
  }): Promise<GetMCPServerResponse> {
    const body: UpdateMCPServerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      tool_capabilities: params.tool_capabilities,
    };

    return this.workerFetch<GetMCPServerResponse>(`/v1/mcp-servers/${params.serverId}`, {
      method: 'PUT',
      json: body,
    });
  }

  /**
   * Connect to an MCP server by ID and receive a short-lived access token.
   * Use the returned access_token as Bearer token when calling the MCP endpoint.
   */
  async connectMCPServer(params: {
    tenant_user_id: string;
    serverId: string;
  }): Promise<ConnectMCPServerResponse> {
    const body: ConnectMCPServerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    };
    const res = await this.workerFetch<ConnectMCPServerResponse>(
      `/v1/mcp-servers/${params.serverId}/connect`,
      { method: 'POST', json: body }
    );
    return {
      ...res,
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

  /**
   * Get memory stats for a user (total claim count across entire memory graph).
   * Worker caches the response for 5 minutes per user.
   */
  async getMemoryStats(params: {
    tenant_user_id: string;
  }): Promise<MemoryStatsResponse> {
    const path = `/v1/memory-stats?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<MemoryStatsResponse>(path, { method: 'GET' });
  }

  /**
   * Get aggregated AI stage cost totals for the app, or for a single user if specified.
   */
  async getCostSummary(params: {
    tenant_user_id?: string;
  } = {}): Promise<CostSummaryResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
    });
    if (params.tenant_user_id) {
      query.set('tenant_user_id', params.tenant_user_id);
    }

    return this.workerFetch<CostSummaryResponse>(
      `/v1/costs/summary?${query.toString()}`,
      { method: 'GET' },
    );
  }

  /**
   * Get daily AI stage cost totals for the app, or for a single user if specified.
   */
  async getCostBreakdown(params: {
    tenant_user_id?: string;
    days?: number;
  } = {}): Promise<CostBreakdownResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
    });
    if (params.tenant_user_id) {
      query.set('tenant_user_id', params.tenant_user_id);
    }
    if (typeof params.days === 'number' && Number.isFinite(params.days)) {
      query.set('days', String(Math.trunc(params.days)));
    }

    return this.workerFetch<CostBreakdownResponse>(
      `/v1/costs/breakdown?${query.toString()}`,
      { method: 'GET' },
    );
  }

  /**
   * Average cost and token totals per ingest run (rows in ai_stage_runs with the same ingest_run_id).
   * Scope: app_id from the client; optional tenant_user_id for a single user, or omit for app-wide (API key only).
   * @param params.days Rolling window in days (default 30). Use 0 or pass allTime: true for all-time averages.
   */
  async getCostUsageIngestAverages(
    params: {
      tenant_user_id?: string;
      days?: number;
      /** When true, ignore days and use all history. */
      allTime?: boolean;
    } = {},
  ): Promise<CostUsageIngestAveragesResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
    });
    if (params.tenant_user_id) {
      query.set('tenant_user_id', params.tenant_user_id);
    }
    if (params.allTime) {
      query.set('days', 'all');
    } else if (typeof params.days === 'number' && Number.isFinite(params.days)) {
      query.set('days', String(Math.trunc(params.days)));
    }

    return this.workerFetch<CostUsageIngestAveragesResponse>(
      `/v1/costs/usage/ingest-averages?${query.toString()}`,
      { method: 'GET' },
    );
  }

  /**
   * Get the app-level billing usage webhook configuration.
   */
  async getBillingUsageWebhook(): Promise<GetBillingUsageWebhookResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
    });

    return this.workerFetch<GetBillingUsageWebhookResponse>(
      `/v1/webhooks/billing-usage?${query.toString()}`,
      { method: 'GET' },
    );
  }

  /**
   * Configure the app-level billing usage webhook.
   */
  async configureBillingUsageWebhook(params: {
    webhook_url: string;
    webhook_secret: string;
    event_types?: Array<'billing.usage.updated'>;
    status?: 'active' | 'disabled';
  }): Promise<ConfigureBillingUsageWebhookResponse> {
    return this.workerFetch<ConfigureBillingUsageWebhookResponse>(
      '/v1/webhooks/billing-usage',
      {
        method: 'PUT',
        json: {
          app_id: this.appId,
          webhook_url: params.webhook_url,
          webhook_secret: params.webhook_secret,
          event_types: params.event_types,
          status: params.status,
        },
      },
    );
  }

  /**
   * Delete the app-level billing usage webhook configuration.
   */
  async deleteBillingUsageWebhook(): Promise<DeleteBillingUsageWebhookResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
    });

    return this.workerFetch<DeleteBillingUsageWebhookResponse>(
      `/v1/webhooks/billing-usage?${query.toString()}`,
      { method: 'DELETE' },
    );
  }

  /**
   * Verify an incoming billing usage webhook against the stored app webhook secret.
   */
  async verifyBillingUsageWebhook(params: {
    payload: string;
    signature: string;
    timestamp: string;
  }): Promise<boolean> {
    const response = await this.workerFetch<{ valid: boolean }>(
      '/v1/webhooks/billing-usage/verify',
      {
        method: 'POST',
        json: {
          app_id: this.appId,
          payload: params.payload,
          received_signature: params.signature,
          received_timestamp: params.timestamp,
        },
      },
    );

    return response.valid;
  }

  /**
   * Verify an incoming Kronos webhook request and optionally validate its payload shape.
   */
  async verifyWebhook<T = unknown>(
    request: Request,
    options: {
      expectedEventType?: string;
      validate?: (payload: unknown) => payload is T;
    } = {},
  ): Promise<T> {
    const payload = await request.text();
    const signature = request.headers.get(KRONOS_WEBHOOK_SIGNATURE_HEADER);
    const timestamp = request.headers.get(KRONOS_WEBHOOK_TIMESTAMP_HEADER);

    if (!signature || !timestamp) {
      throw new KronosWebhookError('Missing webhook signature headers', 401);
    }

    const response = await this.workerFetch<{ valid: boolean }>(
      '/v1/webhooks/verify',
      {
        method: 'POST',
        json: {
          app_id: this.appId,
          payload,
          received_signature: signature,
          received_timestamp: timestamp,
        },
      },
    );

    if (!response.valid) {
      throw new KronosWebhookError('Invalid webhook signature', 401);
    }

    const eventType = request.headers.get(KRONOS_WEBHOOK_EVENT_TYPE_HEADER);
    if (options.expectedEventType && eventType !== options.expectedEventType) {
      throw new KronosWebhookError(
        `Unsupported webhook event type: ${eventType ?? 'missing'}`,
        400,
      );
    }

    let parsedPayload: unknown;
    try {
      parsedPayload = JSON.parse(payload);
    } catch {
      throw new KronosWebhookError('Invalid webhook payload', 400);
    }

    if (options.validate && !options.validate(parsedPayload)) {
      throw new KronosWebhookError('Invalid webhook payload', 400);
    }

    return parsedPayload as T;
  }

  /**
   * Read the current scratchsheet document for a user.
   */
  async getScratchsheet(params: {
    tenant_user_id: string;
  }): Promise<ScratchsheetResponse> {
    const path = `/v1/scratchsheet?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<ScratchsheetResponse>(path, { method: 'GET' });
  }

  /**
   * List scopes for a user. Returns full scope details. Cached 5 min per user.
   */
  async listScopes(params: {
    tenant_user_id: string;
  }): Promise<ListScopesResponse> {
    const path = `/v1/scopes?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<ListScopesResponse>(path, { method: 'GET' });
  }

  /**
   * Get a single scope by ID. Returns full scope details.
   */
  async getScope(params: {
    tenant_user_id: string;
    scope_id: string;
  }): Promise<GetScopeResponse> {
    const path = `/v1/scopes/${encodeURIComponent(params.scope_id)}?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<GetScopeResponse>(path, { method: 'GET' });
  }

  // ---------------------------------------------------------------------------
  // Scope API (Mastra)
  // ---------------------------------------------------------------------------

  /**
   * Create a scope. A backfill job runs asynchronously to populate it.
   * If spec.allowed_source_types is omitted, it defaults to ['all'].
   * Uses the Worker so the scopes list cache is invalidated after create.
   */
  async createScope(params: {
    tenant_user_id: string;
    spec: ScopeSpec;
    created_by: string;
    description?: string;
  }): Promise<CreateScopeResponse> {
    const spec = {
      ...params.spec,
      allowed_source_types: params.spec.allowed_source_types ?? ['all'],
    };
    const body: CreateScopeRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      spec,
      created_by: params.created_by,
      description: params.description,
    };
    return this.workerFetch<CreateScopeResponse>('/v1/scopes', {
      method: 'POST',
      json: body,
    });
  }

  /**
   * Update a scope. Only provided fields are updated.
   * If include_query, exclude_query, match_mode, time_range, or allowed_source_types change,
   * a backfill job runs to recompute membership (response includes backfill_job_id).
   * Otherwise only DB and Neo4j metadata are updated.
   */
  async updateScope(params: {
    tenant_user_id: string;
    scope_id: string;
    name?: string;
    description?: string | null;
    include_query?: string;
    exclude_query?: string | null;
    match_mode?: 'strict' | 'broad';
    time_range?: { start?: string; end?: string };
    allowed_source_types?: string[] | 'all';
  }): Promise<UpdateScopeResponse> {
    const { scope_id, tenant_user_id, ...patch } = params;
    const body: Record<string, unknown> = {};
    if (patch.name !== undefined) body.name = patch.name;
    if (patch.description !== undefined) body.description = patch.description;
    if (patch.include_query !== undefined) body.include_query = patch.include_query;
    if (patch.exclude_query !== undefined) body.exclude_query = patch.exclude_query;
    if (patch.match_mode !== undefined) body.match_mode = patch.match_mode;
    if (patch.time_range !== undefined) body.time_range = patch.time_range;
    if (patch.allowed_source_types !== undefined) body.allowed_source_types = patch.allowed_source_types;

    const path = `/v1/scopes/${encodeURIComponent(scope_id)}?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id,
    }).toString()}`;
    return this.workerFetch<UpdateScopeResponse>(path, {
      method: 'PATCH',
      json: body,
    });
  }

  /**
   * Manually trigger a full backfill refresh for one scope.
   * This recomputes scope membership asynchronously and returns a backfill job id.
   */
  async refreshScope(params: {
    tenant_user_id: string;
    scope_id: string;
  }): Promise<RefreshScopeResponse> {
    const path = `/v1/scopes/${encodeURIComponent(params.scope_id)}/refresh?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<RefreshScopeResponse>(path, {
      method: 'POST',
      json: {},
    });
  }

  /**
   * Soft-delete a scope. Invalidates the scopes list cache for that user.
   */
  async deleteScope(params: {
    tenant_user_id: string;
    scope_id: string;
  }): Promise<{ deleted: boolean }> {
    const path = `/v1/scopes/${encodeURIComponent(params.scope_id)}?${new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    }).toString()}`;
    return this.workerFetch<{ deleted: boolean }>(path, { method: 'DELETE' });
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
    title?: string | null;
    action_description?: string;
    skill_id?: string;
    skill_version_id?: string;
    trigger_description?: string;
    trigger_type?: CreateTriggerRequest['trigger_type'];
    trigger_spec?: CreateTriggerRequest['trigger_spec'];
    next_run_at?: string;
    on_triggered?: CreateTriggerRequest['on_triggered'];
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<CreateTriggerResponse> {
    const body: CreateTriggerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      webhook_url: params.webhook_url,
      webhook_secret: params.webhook_secret,
      title: params.title,
      action_description: params.action_description,
      skill_id: params.skill_id,
      skill_version_id: params.skill_version_id,
      trigger_description: params.trigger_description,
      trigger_type: params.trigger_type,
      trigger_spec: params.trigger_spec,
      next_run_at: params.next_run_at,
      on_triggered: params.on_triggered,
      metadata: params.metadata,
    };

    return this.workerFetch<CreateTriggerResponse>('/v1/triggers', {
      method: 'POST',
      json: body,
      idempotencyKey: params.idempotencyKey,
    });
  }

  /**
   * Get details for a specific trigger.
   */
  async getTriggerDetails(params: {
    tenant_user_id: string;
    trigger_id: string;
  }): Promise<TriggerDetailsRecord> {
    const query = new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    });

    return this.workerFetch<TriggerDetailsRecord>(
      `/v1/triggers/${encodeURIComponent(params.trigger_id)}?${query.toString()}`,
      { method: 'GET' },
    );
  }

  /**
   * List executions for a specific trigger.
   */
  async listTriggerExecutions(params: {
    tenant_user_id: string;
    trigger_id: string;
    limit?: number;
    offset?: number;
  }): Promise<ListTriggerExecutionsResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    });

    if (typeof params.limit === 'number') {
      query.set('limit', String(params.limit));
    }
    if (typeof params.offset === 'number') {
      query.set('offset', String(params.offset));
    }

    return this.workerFetch<ListTriggerExecutionsResponse>(
      `/v1/triggers/${encodeURIComponent(params.trigger_id)}/executions?${query.toString()}`,
      { method: 'GET' },
    );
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
    title?: string | null;
    trigger_type?: UpdateTriggerRequest['trigger_type'];
    trigger_spec?: UpdateTriggerRequest['trigger_spec'];
    next_run_at?: UpdateTriggerRequest['next_run_at'];
    action_description?: string;
    skill_id?: string | null;
    skill_version_id?: string | null;
    on_triggered?: UpdateTriggerRequest['on_triggered'];
    status?: string;
    metadata?: Record<string, unknown>;
  }): Promise<UpdateTriggerResponse> {
    const body: UpdateTriggerRequest = {
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
      webhook_url: params.webhook_url,
      title: params.title,
      trigger_type: params.trigger_type,
      trigger_spec: params.trigger_spec,
      next_run_at: params.next_run_at,
      action_description: params.action_description,
      skill_id: params.skill_id,
      skill_version_id: params.skill_version_id,
      on_triggered: params.on_triggered,
      status: params.status,
      metadata: params.metadata,
    };
    
    return this.workerFetch<UpdateTriggerResponse>(`/v1/triggers/${params.trigger_id}`, {
      method: 'PUT',
      json: body,
    });
  }

  /**
   * Delete a trigger.
   */
  async deleteTrigger(params: {
    tenant_user_id: string;
    trigger_id: string;
  }): Promise<DeleteTriggerResponse> {
    const query = new URLSearchParams({
      app_id: this.appId,
      tenant_user_id: params.tenant_user_id,
    });

    return this.workerFetch<DeleteTriggerResponse>(
      `/v1/triggers/${encodeURIComponent(params.trigger_id)}?${query.toString()}`,
      { method: 'DELETE' }
    );
  }

  // ---------------------------------------------------------------------------
  // Frontend Tokens (Server-side only)
  // ---------------------------------------------------------------------------

  /**
   * Issue a short-lived, user-scoped frontend token.
   * The browser can use this token directly against the Kronos worker for
   * allowed operations (e.g. trigger CRUD) without needing the app API key.
   *
   * This method must be called from a trusted server environment.
   */
  async createFrontendToken(params: {
    tenantUserId: string;
    ttlSeconds?: number;
    ops?: string[];
  }): Promise<CreateFrontendTokenResponse> {
    const res = await this.workerFetch<{ token: string; expires_at: string }>(
      '/v1/frontend-tokens',
      {
        method: 'POST',
        json: {
          app_id: this.appId,
          tenant_user_id: params.tenantUserId,
          ttl_seconds: params.ttlSeconds,
          ops: params.ops,
        },
      },
    );
    return { token: res.token, expiresAt: res.expires_at };
  }

  // ---------------------------------------------------------------------------
  // Skills API (Worker)
  // ---------------------------------------------------------------------------

  /**
   * Canonical skills API with operation-based contract.
   */
  async manageSkill(params: SkillManageParams): Promise<SkillManageResponse> {
    const idempotencyKey =
      params.operation === 'create' || params.operation === 'update'
        ? params.idempotencyKey
        : undefined;

    return this.workerFetch<SkillManageResponse>('/v1/skills/manage', {
      method: 'POST',
      json: {
        ...params,
        app_id: this.appId,
      },
      idempotencyKey,
    });
  }

  private async resolveContextGraphSkillId(
    tenantUserId: string
  ): Promise<string | null> {
    const listed = await this.manageSkill({
      operation: 'list',
      tenant_user_id: tenantUserId,
      include_internal: true,
    });

    const match = (listed.skills ?? []).find(
      (skill) => skill.name === INTERNAL_CONTEXT_GRAPH_SKILL_NAME
    );

    return match?.skill_id ?? null;
  }

  private parseContextGraphProcedures(
    files: Array<{ path: string; content?: string }>
  ): ContextGraphProcedureSummary[] {
    return files
      .filter((file) => file.path.startsWith('procedures/') && file.path.endsWith('.md'))
      .map((file) => {
        const content = file.content ?? '';
        const normalized = content.replace(/\r\n/g, '\n');

        if (normalized.startsWith('---\n')) {
          const endIndex = normalized.indexOf('\n---\n', 4);
          if (endIndex !== -1) {
            const frontmatter = normalized.slice(4, endIndex);
            const metadata: Record<string, string> = {};
            for (const line of frontmatter.split('\n')) {
              const separatorIndex = line.indexOf(':');
              if (separatorIndex === -1) continue;
              const key = line.slice(0, separatorIndex).trim();
              const value = line.slice(separatorIndex + 1).trim();
              if (key && value) {
                metadata[key] = value;
              }
            }

            return {
              title: metadata.title || (file.path.split('/').pop() ?? file.path),
              description: metadata.description || '',
              path: file.path,
            };
          }
        }

        const lines = content.split(/\r?\n/);
        const titleLine = lines.find((line) => line.startsWith('# '));
        const title = titleLine ? titleLine.replace(/^#\s+/, '').trim() : file.path.split('/').pop() ?? file.path;
        const description =
          lines
            .slice(1)
            .map((line) => line.trim())
            .find((line) => line.length > 0 && !line.startsWith('#')) ?? '';

        return {
          title,
          description,
          path: file.path,
        };
      })
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async getContextGraph(params: {
    tenant_user_id: string;
  }): Promise<ContextGraphSummaryResponse> {
    const skillId = await this.resolveContextGraphSkillId(params.tenant_user_id);
    if (!skillId) {
      return {
        skill_id: null,
        procedures: [],
      };
    }

    const treeResult = await this.manageSkill({
      operation: 'read',
      tenant_user_id: params.tenant_user_id,
      skill_id: skillId,
      mode: 'tree',
    });

    const procedurePaths = (treeResult.tree ?? [])
      .filter((node) => node.kind === 'file' && node.path.startsWith('procedures/') && node.path.endsWith('.md'))
      .map((node) => node.path);

    if (procedurePaths.length === 0) {
      return {
        skill_id: skillId,
        procedures: [],
      };
    }

    const filesResult = await this.manageSkill({
      operation: 'read',
      tenant_user_id: params.tenant_user_id,
      skill_id: skillId,
      mode: 'files',
      files: procedurePaths,
      fileContent: 'full',
    });

    return {
      skill_id: skillId,
      procedures: this.parseContextGraphProcedures(filesResult.files ?? []),
    };
  }

  async readContextGraph(params: {
    tenant_user_id: string;
    path?: string;
  }): Promise<ContextGraphReadResponse> {
    const skillId = await this.resolveContextGraphSkillId(params.tenant_user_id);
    const requestedPath = params.path?.trim() || 'SKILL.md';

    if (!skillId) {
      return {
        skill_id: null,
        path: requestedPath,
        content: null,
      };
    }

    if (requestedPath === 'SKILL.md') {
      const result = await this.manageSkill({
        operation: 'read',
        tenant_user_id: params.tenant_user_id,
        skill_id: skillId,
        mode: 'instructions',
      });

      return {
        skill_id: skillId,
        path: 'SKILL.md',
        content: result.instructions ?? null,
      };
    }

    const result = await this.manageSkill({
      operation: 'read',
      tenant_user_id: params.tenant_user_id,
      skill_id: skillId,
      mode: 'files',
      files: [requestedPath],
      fileContent: 'full',
    });

    const file = (result.files ?? []).find((entry) => entry.path === requestedPath);

    return {
      skill_id: skillId,
      path: requestedPath,
      content: file?.content ?? null,
    };
  }
}
