import {
  KronosBadRequestError,
  KronosError,
  KronosForbiddenError,
  KronosNotFoundError,
  KronosServerError,
  KronosUnauthorizedError,
} from './errors';
import { KRONOS_DEFAULT_WORKER_URL } from './defaults';
import { generateIdempotencyKey } from './utils';
import type {
  ContextGraphProcedureSummary,
  ContextGraphReadResponse,
  ContextGraphSummaryResponse,
  ConnectMCPServerResponse,
  CostBreakdownResponse,
  CostSummaryResponse,
  CostUsageIngestAveragesResponse,
  CreateDelegatedTokenResponse,
  CreateDelegatedTokenRequest,
  CreateTriggerResponse,
  DeleteTriggerResponse,
  GetMCPServerResponse,
  GetScopeResponse,
  IngestResponse,
  KronosClientConfig,
  KronosAuthorizationCodeExchangeParams,
  KronosAuthorizationUrlOptions,
  KronosGrantLlmUsageResponse,
  KronosGrantSummary,
  KronosRefreshTokenParams,
  KronosRevokeParams,
  KronosTokenSet,
  KronosUserClientConfig,
  ListScopesResponse,
  ListTriggerExecutionsResponse,
  ListTriggersResponse,
  MemoryStatsResponse,
  MemoryQueryResponse,
  ScratchsheetResponse,
  SkillFileContentMode,
  SkillFileInput,
  SkillManageResponse,
  SkillReadMode,
  TriggerDetailsRecord,
  TriggerType,
  TriggerStatus,
  TriggerUpdatePatch,
  CronRecurringSpec,
  CronOneOffSpec,
  OnTriggered,
  UpdateTriggerResponse,
  LLMChatParams,
  LLMChatResponse,
  LLMStreamChunk,
  WalletBalanceResponse,
  WalletTransactionsResponse,
} from './types';

const INTERNAL_CONTEXT_GRAPH_SKILL_NAME = '__internal_context_graph__';

type DelegatedSkillManageParams =
  | {
      operation: 'create';
      name: string;
      description: string;
      instructions: string;
      files?: SkillFileInput[];
      metadata?: Record<string, unknown>;
      idempotencyKey?: string;
    }
  | {
      operation: 'list';
      include_internal?: boolean;
    }
  | {
      operation: 'read';
      skill_id: string;
      mode: SkillReadMode;
      files?: string[];
      fileContent?: SkillFileContentMode;
    }
  | {
      operation: 'update';
      skill_id: string;
      patch: {
        name?: string;
        description?: string;
        instructions?: string;
        files?: {
          upsert?: SkillFileInput[];
          removePaths?: string[];
        };
        metadata?: Record<string, unknown> | null;
      };
      idempotencyKey?: string;
    }
  | {
      operation: 'delete';
      skill_id: string;
    };

function resolveBaseUrl(configValue: string | undefined, envValue: string | undefined, fallback: string): string {
  const fromConfig = configValue?.trim();
  if (fromConfig) return fromConfig.replace(/\/$/, '');
  const fromEnv = envValue?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  return fallback.replace(/\/$/, '');
}

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!res.ok) {
    const errBody = body as { error?: string } | null;
    const message =
      errBody && typeof errBody.error === 'string'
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

export class KronosUserClient {
  private readonly bearerToken: string;
  private readonly workerUrl: string;
  private readonly baseUrl: string;

  readonly grant: {
    getSummary: () => Promise<KronosGrantSummary>;
    getLlmUsage: (params?: { months?: number }) => Promise<KronosGrantLlmUsageResponse>;
  };

  readonly memory: {
    getStats: () => Promise<MemoryStatsResponse>;
    query: (params: { query: string; scopeIds?: string[] }) => Promise<MemoryQueryResponse>;
    ingest: (params: {
      source_type: string;
      priority?: 'low' | 'medium' | 'high';
      addToMemory?: boolean;
      content: { type: 'text'; text: string };
      metadata?: Record<string, unknown>;
      idempotencyKey?: string;
    }) => Promise<IngestResponse>;
  };

  readonly scopes: {
    list: () => Promise<ListScopesResponse>;
    get: (scopeId: string) => Promise<GetScopeResponse>;
  };

  readonly costs: {
    getSummary: () => Promise<CostSummaryResponse>;
    getBreakdown: (params?: { days?: number }) => Promise<CostBreakdownResponse>;
    getIngestAverages: (
      params?: { days?: number; allTime?: boolean },
    ) => Promise<CostUsageIngestAveragesResponse>;
  };

  readonly triggers: {
    list: () => Promise<ListTriggersResponse>;
    get: (triggerId: string) => Promise<TriggerDetailsRecord>;
    /** Create a trigger from a natural-language description — Kronos classifies the schedule automatically. */
    create: (params: {
      /** Natural-language description of when/how often to fire, e.g. "every weekday at 9am". */
      description: string;
      webhookUrl: string;
      webhookSecret: string;
      title?: string;
      actionDescription?: string;
      metadata?: Record<string, unknown>;
      idempotencyKey?: string;
    }) => Promise<{ triggerId?: string; accepted?: boolean }>;
    /** Create a trigger with an explicit type and spec — no LLM classification. */
    schedule: (params: {
      title: string;
      type: TriggerType;
      /** `CronRecurringSpec` (`{ cron }`) for recurring, `CronOneOffSpec` (`{ scheduled_at }`) for one-off. */
      spec: CronRecurringSpec | CronOneOffSpec | Record<string, unknown>;
      webhookUrl: string;
      webhookSecret: string;
      actionDescription?: string;
      onTriggered?: OnTriggered | null;
      nextRunAt?: string;
      metadata?: Record<string, unknown>;
      idempotencyKey?: string;
    }) => Promise<{ triggerId: string }>;
    update: (triggerId: string, patch: TriggerUpdatePatch) => Promise<UpdateTriggerResponse>;
    /** Disable a trigger without deleting it. */
    pause: (triggerId: string) => Promise<UpdateTriggerResponse>;
    /** Re-enable a paused trigger. */
    resume: (triggerId: string) => Promise<UpdateTriggerResponse>;
    delete: (triggerId: string) => Promise<DeleteTriggerResponse>;
    listExecutions: (triggerId: string, params?: { limit?: number; offset?: number }) => Promise<ListTriggerExecutionsResponse>;
  };

  /**
   * Skills API (work in progress) — interface may change.
   */
  readonly skills: {
    list: (params?: { include_internal?: boolean }) => Promise<SkillManageResponse>;
    create: (params: {
      name: string;
      description: string;
      instructions: string;
      files?: SkillFileInput[];
      metadata?: Record<string, unknown>;
      idempotencyKey?: string;
    }) => Promise<SkillManageResponse>;
    read: (params: {
      skill_id: string;
      mode: SkillReadMode;
      files?: string[];
      fileContent?: SkillFileContentMode;
    }) => Promise<SkillManageResponse>;
    update: (params: {
      skill_id: string;
      patch: {
        name?: string;
        description?: string;
        instructions?: string;
        files?: {
          upsert?: SkillFileInput[];
          removePaths?: string[];
        };
        metadata?: Record<string, unknown> | null;
      };
      idempotencyKey?: string;
    }) => Promise<SkillManageResponse>;
    delete: (skillId: string) => Promise<SkillManageResponse>;
    getContextGraph: () => Promise<ContextGraphSummaryResponse>;
    readContextGraph: (params?: { path?: string }) => Promise<ContextGraphReadResponse>;
  };

  readonly mcp: {
    getServer: (serverId: string) => Promise<GetMCPServerResponse>;
    connect: (serverId?: string) => Promise<ConnectMCPServerResponse>;
  };

  readonly llm: {
    chat: (params: LLMChatParams) => Promise<LLMChatResponse>;
    chatStream: (params: LLMChatParams) => AsyncGenerator<LLMStreamChunk>;
    asOpenAIConfig: (
      model: string,
      options?: { conversationId?: string },
    ) => { baseURL: string; apiKey: string; model: string; headers?: Record<string, string> };
  };

  readonly wallet: {
    getBalance: () => Promise<WalletBalanceResponse>;
    getTransactions: (params?: { limit?: number; offset?: number }) => Promise<WalletTransactionsResponse>;
  };

  constructor(config: KronosUserClientConfig) {
    const token = config.accessToken?.trim();
    if (!token) {
      throw new Error('KronosUserClient: accessToken is required');
    }

    this.bearerToken = token;
    this.workerUrl = resolveBaseUrl(
      config.workerUrl,
      process.env.KRONOS_OVERRIDE_WORKER_URL,
      KRONOS_DEFAULT_WORKER_URL,
    );
    this.baseUrl = resolveBaseUrl(
      config.baseUrl,
      process.env.KRONOS_OVERRIDE_BASE_URL,
      this.workerUrl,
    );

    this.grant = {
      getSummary: this.getGrantSummary.bind(this),
      getLlmUsage: this.getGrantLlmUsage.bind(this),
    };

    this.memory = {
      getStats: this.getMemoryStats.bind(this),
      query: this.queryMemory.bind(this),
      ingest: this.ingest.bind(this),
    };

    this.scopes = {
      list: this.listScopes.bind(this),
      get: this.getScope.bind(this),
    };

    this.costs = {
      getSummary: this.getCostSummary.bind(this),
      getBreakdown: this.getCostBreakdown.bind(this),
      getIngestAverages: this.getCostUsageIngestAverages.bind(this),
    };

    this.triggers = {
      list: this.listTriggers.bind(this),
      get: this.getTriggerDetails.bind(this),
      create: this.triggerCreate.bind(this),
      schedule: this.triggerSchedule.bind(this),
      update: this.triggerUpdate.bind(this),
      pause: this.triggerPause.bind(this),
      resume: this.triggerResume.bind(this),
      delete: this.deleteTrigger.bind(this),
      listExecutions: this.triggerListExecutions.bind(this),
    };

    // Skills API — work in progress; interface subject to change.
    this.skills = {
      list: async (params = {}) =>
        this.manageSkill({
          operation: 'list',
          include_internal: params.include_internal,
        }),
      create: async (params) =>
        this.manageSkill({
          operation: 'create',
          name: params.name,
          description: params.description,
          instructions: params.instructions,
          files: params.files,
          metadata: params.metadata,
          idempotencyKey: params.idempotencyKey,
        }),
      read: async (params) =>
        this.manageSkill({
          operation: 'read',
          skill_id: params.skill_id,
          mode: params.mode,
          files: params.files,
          fileContent: params.fileContent,
        }),
      update: async (params) =>
        this.manageSkill({
          operation: 'update',
          skill_id: params.skill_id,
          patch: params.patch,
          idempotencyKey: params.idempotencyKey,
        }),
      delete: async (skillId) =>
        this.manageSkill({
          operation: 'delete',
          skill_id: skillId,
        }),
      getContextGraph: this.getContextGraph.bind(this),
      readContextGraph: this.readContextGraph.bind(this),
    };

    this.mcp = {
      getServer: this.getMCPServer.bind(this),
      connect: this.connectMCPServer.bind(this),
    };

    this.llm = {
      chat: this.llmChat.bind(this),
      chatStream: this.llmChatStream.bind(this) as (params: LLMChatParams) => AsyncGenerator<LLMStreamChunk>,
      asOpenAIConfig: this.llmAsOpenAIConfig.bind(this),
    };

    this.wallet = {
      getBalance: this.walletGetBalance.bind(this),
      getTransactions: this.walletGetTransactions.bind(this),
    };
  }

  private parseContextGraphProcedures(
    files: Array<{ path: string; content?: string }>,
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
        const title = titleLine
          ? titleLine.replace(/^#\s+/, '').trim()
          : file.path.split('/').pop() ?? file.path;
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

  private async resolveContextGraphSkillId(): Promise<string | null> {
    const listed = await this.manageSkill({
      operation: 'list',
      include_internal: true,
    });

    const match = (listed.skills ?? []).find(
      (skill) => skill.name === INTERNAL_CONTEXT_GRAPH_SKILL_NAME,
    );

    return match?.skill_id ?? null;
  }

  private async workerFetch<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      json?: object;
      idempotencyKey?: string;
    } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.bearerToken}`,
    };
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    const response = await fetch(`${this.workerUrl}${path}`, {
      method: options.method ?? (options.json ? 'POST' : 'GET'),
      headers,
      body: options.json ? JSON.stringify(options.json) : undefined,
    });
    return handleResponse<T>(response);
  }

  async getGrantSummary(): Promise<KronosGrantSummary> {
    const response = await this.workerFetch<{ grant: KronosGrantSummary }>('/v1/platform/grant');
    return response.grant;
  }

  async getGrantLlmUsage(
    params: { months?: number } = {},
  ): Promise<KronosGrantLlmUsageResponse> {
    const query = new URLSearchParams();
    if (typeof params.months === 'number' && Number.isFinite(params.months)) {
      query.set('months', String(Math.max(1, Math.trunc(params.months))));
    }
    const suffix = query.toString();
    return this.workerFetch<KronosGrantLlmUsageResponse>(
      suffix ? `/v1/platform/grant/llm-usage?${suffix}` : '/v1/platform/grant/llm-usage',
      { method: 'GET' },
    );
  }

  async getMemoryStats(): Promise<MemoryStatsResponse> {
    return this.workerFetch<MemoryStatsResponse>('/v1/platform/memory-stats');
  }

  async queryMemory(params: {
    query: string;
    scopeIds?: string[];
  }): Promise<MemoryQueryResponse> {
    return this.workerFetch<MemoryQueryResponse>('/v1/platform/query', {
      method: 'POST',
      json: {
        query: params.query,
        ...(Array.isArray(params.scopeIds) && params.scopeIds.length > 0
          ? { scope_ids: params.scopeIds }
          : {}),
      },
    });
  }

  async ingest(params: {
    source_type: string;
    priority?: 'low' | 'medium' | 'high';
    addToMemory?: boolean;
    content: { type: 'text'; text: string };
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<IngestResponse> {
    return this.workerFetch<IngestResponse>('/v1/platform/ingest', {
      method: 'POST',
      idempotencyKey: params.idempotencyKey ?? generateIdempotencyKey(),
      json: {
        source_type: params.source_type,
        priority: params.priority,
        addToMemory: params.addToMemory,
        content: params.content,
        metadata: params.metadata,
      },
    });
  }

  async listScopes(): Promise<ListScopesResponse> {
    return this.workerFetch<ListScopesResponse>('/v1/platform/scopes');
  }

  async getScope(scopeId: string): Promise<GetScopeResponse> {
    return this.workerFetch<GetScopeResponse>(`/v1/platform/scopes/${encodeURIComponent(scopeId)}`);
  }


  async createDelegatedToken(
    params: CreateDelegatedTokenRequest = {},
  ): Promise<CreateDelegatedTokenResponse> {
    const response = await this.workerFetch<{ token: string; expires_at: string }>(
      '/v1/platform/delegated-tokens',
      {
        method: 'POST',
        json: {
          ttl_seconds: params.ttlSeconds,
          ops: params.ops,
        },
      },
    );

    return {
      token: response.token,
      expiresAt: response.expires_at,
    };
  }

  async getMCPServer(serverId: string): Promise<GetMCPServerResponse> {
    return this.workerFetch<GetMCPServerResponse>(
      `/v1/platform/mcp-servers/${encodeURIComponent(serverId)}`,
      { method: 'GET' },
    );
  }

  async connectMCPServer(serverId?: string): Promise<ConnectMCPServerResponse> {
    const path = serverId
      ? `/v1/platform/mcp-servers/${encodeURIComponent(serverId)}/connect`
      : '/v1/platform/mcp/connect';
    return this.workerFetch<ConnectMCPServerResponse>(path, {
      method: 'POST',
      json: {},
    });
  }

  async getScratchsheet(): Promise<ScratchsheetResponse> {
    return this.workerFetch<ScratchsheetResponse>('/v1/scratchsheet', {
      method: 'GET',
    });
  }

  async getCostSummary(): Promise<CostSummaryResponse> {
    return this.workerFetch<CostSummaryResponse>('/v1/platform/costs/summary', {
      method: 'GET',
    });
  }

  async getCostBreakdown(params: { days?: number } = {}): Promise<CostBreakdownResponse> {
    const query = new URLSearchParams();
    if (typeof params.days === 'number' && Number.isFinite(params.days)) {
      query.set('days', String(Math.trunc(params.days)));
    }
    const suffix = query.toString();
    return this.workerFetch<CostBreakdownResponse>(
      suffix ? `/v1/platform/costs/breakdown?${suffix}` : '/v1/platform/costs/breakdown',
      { method: 'GET' },
    );
  }

  async getCostUsageIngestAverages(
    params: { days?: number; allTime?: boolean } = {},
  ): Promise<CostUsageIngestAveragesResponse> {
    const query = new URLSearchParams();
    if (params.allTime) {
      query.set('days', 'all');
    } else if (typeof params.days === 'number' && Number.isFinite(params.days)) {
      query.set('days', String(Math.trunc(params.days)));
    }
    const suffix = query.toString();
    return this.workerFetch<CostUsageIngestAveragesResponse>(
      suffix
        ? `/v1/platform/costs/usage/ingest-averages?${suffix}`
        : '/v1/platform/costs/usage/ingest-averages',
      { method: 'GET' },
    );
  }

  private async listTriggers(): Promise<ListTriggersResponse> {
    return this.workerFetch<ListTriggersResponse>('/v1/platform/triggers', {
      method: 'GET',
    });
  }

  private async createTrigger(params: {
    webhook_url: string;
    webhook_secret: string;
    title?: string | null;
    action_description?: string;
    skill_id?: string;
    skill_version_id?: string;
    trigger_description?: string;
    trigger_type?: 'cron_recurring' | 'cron_oneoff' | 'nl_webhook';
    trigger_spec?: Record<string, unknown>;
    next_run_at?: string;
    on_triggered?: unknown;
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<CreateTriggerResponse> {
    return this.workerFetch<CreateTriggerResponse>('/v1/platform/triggers', {
      method: 'POST',
      idempotencyKey: params.idempotencyKey,
      json: {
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
      },
    });
  }

  private async getTriggerDetails(triggerId: string): Promise<TriggerDetailsRecord> {
    return this.workerFetch<TriggerDetailsRecord>(
      `/v1/platform/triggers/${encodeURIComponent(triggerId)}`,
      { method: 'GET' },
    );
  }

  private async listTriggerExecutions(params: {
    triggerId: string;
    limit?: number;
    offset?: number;
  }): Promise<ListTriggerExecutionsResponse> {
    const query = new URLSearchParams();
    if (typeof params.limit === 'number') {
      query.set('limit', String(params.limit));
    }
    if (typeof params.offset === 'number') {
      query.set('offset', String(params.offset));
    }
    const suffix = query.toString();
    return this.workerFetch<ListTriggerExecutionsResponse>(
      suffix
        ? `/v1/platform/triggers/${encodeURIComponent(params.triggerId)}/executions?${suffix}`
        : `/v1/platform/triggers/${encodeURIComponent(params.triggerId)}/executions`,
      { method: 'GET' },
    );
  }

  private async updateTrigger(params: {
    triggerId: string;
    webhook_url?: string;
    title?: string | null;
    trigger_type?: 'cron_recurring' | 'cron_oneoff' | 'nl_webhook';
    trigger_spec?: Record<string, unknown>;
    next_run_at?: string | null;
    action_description?: string;
    skill_id?: string | null;
    skill_version_id?: string | null;
    on_triggered?: unknown;
    status?: string;
    metadata?: Record<string, unknown>;
  }): Promise<UpdateTriggerResponse> {
    return this.workerFetch<UpdateTriggerResponse>(
      `/v1/platform/triggers/${encodeURIComponent(params.triggerId)}`,
      {
        method: 'PUT',
        json: {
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
        },
      },
    );
  }

  private async deleteTrigger(triggerId: string): Promise<DeleteTriggerResponse> {
    return this.workerFetch<DeleteTriggerResponse>(
      `/v1/platform/triggers/${encodeURIComponent(triggerId)}`,
      { method: 'DELETE' },
    );
  }

  private async triggerCreate(params: {
    description: string;
    webhookUrl: string;
    webhookSecret: string;
    title?: string;
    actionDescription?: string;
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<{ triggerId?: string; accepted?: boolean }> {
    const raw = await this.createTrigger({
      trigger_description: params.description,
      webhook_url: params.webhookUrl,
      webhook_secret: params.webhookSecret,
      title: params.title,
      action_description: params.actionDescription,
      metadata: params.metadata,
      idempotencyKey: params.idempotencyKey,
    });
    return {
      ...(raw.trigger_id ? { triggerId: raw.trigger_id } : {}),
      ...(raw.accepted !== undefined ? { accepted: raw.accepted } : {}),
    };
  }

  private async triggerSchedule(params: {
    title: string;
    type: TriggerType;
    spec: CronRecurringSpec | CronOneOffSpec | Record<string, unknown>;
    webhookUrl: string;
    webhookSecret: string;
    actionDescription?: string;
    onTriggered?: OnTriggered | null;
    nextRunAt?: string;
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
  }): Promise<{ triggerId: string }> {
    const raw = await this.createTrigger({
      trigger_type: params.type,
      trigger_spec: params.spec as Record<string, unknown>,
      webhook_url: params.webhookUrl,
      webhook_secret: params.webhookSecret,
      title: params.title,
      action_description: params.actionDescription,
      on_triggered: params.onTriggered ?? undefined,
      next_run_at: params.nextRunAt,
      metadata: params.metadata,
      idempotencyKey: params.idempotencyKey,
    });
    if (!raw.trigger_id) {
      throw new KronosError('Trigger creation did not return a trigger_id', 500);
    }
    return { triggerId: raw.trigger_id };
  }

  private async triggerUpdate(
    triggerId: string,
    patch: TriggerUpdatePatch,
  ): Promise<UpdateTriggerResponse> {
    return this.updateTrigger({
      triggerId,
      webhook_url: patch.webhookUrl,
      title: patch.title,
      trigger_type: patch.type,
      trigger_spec: patch.spec as Record<string, unknown> | undefined,
      next_run_at: patch.nextRunAt,
      action_description: patch.actionDescription,
      on_triggered: patch.onTriggered ?? undefined,
      status: patch.status,
      metadata: patch.metadata,
    });
  }

  private async triggerPause(triggerId: string): Promise<UpdateTriggerResponse> {
    return this.triggerUpdate(triggerId, { status: 'disabled' });
  }

  private async triggerResume(triggerId: string): Promise<UpdateTriggerResponse> {
    return this.triggerUpdate(triggerId, { status: 'active' });
  }

  private async triggerListExecutions(
    triggerId: string,
    params: { limit?: number; offset?: number } = {},
  ): Promise<ListTriggerExecutionsResponse> {
    return this.listTriggerExecutions({ triggerId, limit: params.limit, offset: params.offset });
  }

  private async manageSkill(params: DelegatedSkillManageParams): Promise<SkillManageResponse> {
    const idempotencyKey = 'idempotencyKey' in params ? params.idempotencyKey : undefined;

    return this.workerFetch<SkillManageResponse>('/v1/platform/skills/manage', {
      method: 'POST',
      json: params as unknown as object,
      idempotencyKey,
    });
  }

  async getContextGraph(): Promise<ContextGraphSummaryResponse> {
    const skillId = await this.resolveContextGraphSkillId();
    if (!skillId) {
      return {
        skill_id: null,
        procedures: [],
      };
    }

    const treeResult = await this.manageSkill({
      operation: 'read',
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

  async readContextGraph(params: { path?: string } = {}): Promise<ContextGraphReadResponse> {
    const skillId = await this.resolveContextGraphSkillId();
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

  private async llmChat(params: LLMChatParams): Promise<LLMChatResponse> {
    return this.workerFetch<LLMChatResponse>('/v1/platform/llm/chat/completions', {
      method: 'POST',
      json: { ...params, stream: false },
    });
  }

  private llmAsOpenAIConfig(
    model: string,
    options?: { conversationId?: string },
  ): { baseURL: string; apiKey: string; model: string; headers?: Record<string, string> } {
    const config: { baseURL: string; apiKey: string; model: string; headers?: Record<string, string> } = {
      baseURL: `${this.workerUrl}/v1/platform/llm`,
      apiKey: this.bearerToken,
      model,
    };
    if (options?.conversationId) {
      config.headers = { 'X-Conversation-Id': options.conversationId };
    }
    return config;
  }

  private async *llmChatStream(params: LLMChatParams): AsyncGenerator<LLMStreamChunk> {
    const response = await fetch(`${this.workerUrl}/v1/platform/llm/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.bearerToken}`,
      },
      body: JSON.stringify({ ...params, stream: true }),
    });

    if (!response.ok) {
      // Re-use existing error handling
      await handleResponse(response);
      return;
    }

    if (!response.body) {
      return;
    }

    yield* parseSseStream<LLMStreamChunk>(response.body);
  }

  private async walletGetBalance(): Promise<WalletBalanceResponse> {
    return this.workerFetch<WalletBalanceResponse>('/v1/platform/wallet', {
      method: 'GET',
    });
  }

  private async walletGetTransactions(
    params?: { limit?: number; offset?: number },
  ): Promise<WalletTransactionsResponse> {
    const searchParams = new URLSearchParams();
    if (params?.limit != null) searchParams.set('limit', String(params.limit));
    if (params?.offset != null) searchParams.set('offset', String(params.offset));
    const qs = searchParams.toString();
    return this.workerFetch<WalletTransactionsResponse>(
      `/v1/platform/wallet/transactions${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
    );
  }
}

async function* parseSseStream<T>(body: ReadableStream<Uint8Array>): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      // Keep the last (possibly incomplete) line in the buffer
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const data = trimmed.slice(6);
        if (data === '[DONE]') return;
        try {
          yield JSON.parse(data) as T;
        } catch {
          // skip malformed chunks
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export class KronosClient {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly baseUrl: string;
  private readonly workerUrl: string;

  constructor(config: KronosClientConfig) {
    if (!config.clientId) {
      throw new Error('KronosClient: clientId is required');
    }
    if (!config.clientSecret) {
      throw new Error('KronosClient: clientSecret is required');
    }

    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.workerUrl = resolveBaseUrl(
      config.workerUrl,
      process.env.KRONOS_OVERRIDE_WORKER_URL,
      KRONOS_DEFAULT_WORKER_URL,
    );
    this.baseUrl = resolveBaseUrl(
      config.baseUrl,
      process.env.KRONOS_OVERRIDE_BASE_URL,
      this.workerUrl,
    );
  }

  getAuthorizationUrl(options: KronosAuthorizationUrlOptions): string {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: options.redirectUri,
      response_type: 'code',
      scope: options.scopes.join(' '),
    });

    if (options.state) {
      params.set('state', options.state);
    }
    if (Array.isArray(options.llmModels) && options.llmModels.length > 0) {
      params.set('llm_models', options.llmModels.join(','));
    }
    if (options.codeChallenge) {
      params.set('code_challenge', options.codeChallenge);
      params.set('code_challenge_method', options.codeChallengeMethod ?? 'S256');
    }

    return `${this.baseUrl}/oauth/authorize?${params.toString()}`;
  }

  async exchangeCode(
    params: KronosAuthorizationCodeExchangeParams,
  ): Promise<KronosTokenSet> {
    const response = await fetch(`${this.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code: params.code,
        redirect_uri: params.redirectUri,
        code_verifier: params.codeVerifier,
      }),
    });

    return handleResponse<KronosTokenSet>(response);
  }

  async refreshToken(params: KronosRefreshTokenParams): Promise<KronosTokenSet> {
    const response = await fetch(`${this.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: params.refreshToken,
      }),
    });

    return handleResponse<KronosTokenSet>(response);
  }

  async revoke(params: KronosRevokeParams): Promise<{ success: boolean }> {
    const response = await fetch(`${this.baseUrl}/oauth/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        token: params.token,
        grant_id: params.grantId,
      }),
    });

    return handleResponse<{ success: boolean }>(response);
  }

  forUser(kronosUserId: string): KronosUserClient;
  forUser(tokenSet: Pick<KronosTokenSet, 'kronosUserId'>): KronosUserClient;
  forUser(user: string | Pick<KronosTokenSet, 'kronosUserId'>): KronosUserClient {
    const kronosUserId = typeof user === 'string' ? user : user.kronosUserId;
    return new KronosUserClient({
      accessToken: `${this.clientSecret}:${kronosUserId}`,
      workerUrl: this.workerUrl,
      baseUrl: this.baseUrl,
    });
  }
}

/**
 * Create a Kronos app client. Reads `KRONOS_OVERRIDE_WORKER_URL` from env automatically.
 *
 * @example
 * const kronos = createKronos({ clientId, clientSecret });
 * const userKronos = kronos.forUser(kronosUserId);
 * await userKronos.memory.query({ query: "..." });
 * const { url } = await userKronos.mcp.connect();
 * const config = userKronos.llm.asOpenAIConfig("anthropic/claude-3.5-sonnet");
 */
export function createKronos(config: {
  clientId: string;
  clientSecret: string;
}): KronosClient {
  return new KronosClient(config);
}
