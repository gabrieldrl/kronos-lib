import { useCallback, useEffect, useState } from 'react';
import type {
  TriggerRecord,
  TriggerDetailsRecord,
  ListTriggersResponse,
  ListTriggerExecutionsResponse,
  UpdateTriggerResponse,
  DeleteTriggerResponse,
  MemoryStatsResponse,
  CostSummaryResponse,
  CostBreakdownResponse,
  CostUsageIngestAveragesResponse,
  GetMCPServerResponse,
  ConnectMCPServerResponse,
  ScopeDetail,
  ListScopesResponse,
  CreateScopeResponse,
  RefreshScopeResponse,
  UpdateScopeResponse,
  SkillSummaryRecord,
  SkillManageResponse,
  SkillFileInput,
  SkillReadMode,
  SkillFileContentMode,
  ContextGraphSummaryResponse,
  ContextGraphReadResponse,
  SkillFileRecord,
} from '../types';
import { useKronosContext } from './KronosProvider';

const INTERNAL_CONTEXT_GRAPH_SKILL_NAME = '__internal_context_graph__';

// ---------------------------------------------------------------------------
// Legacy ops interface (kept for backward compatibility)
// ---------------------------------------------------------------------------

export interface KronosTriggerOps {
  listTriggers(params: {
    tenantUserId: string;
  }): Promise<ListTriggersResponse>;

  createNlTrigger(params: {
    tenantUserId: string;
    title: string;
    nl: string;
    actionDescription: string;
    webhookUrl: string;
    webhookSecret: string;
  }): Promise<{ triggerId: string | null }>;

  getTriggerDetails?(params: {
    tenantUserId: string;
    triggerId: string;
  }): Promise<TriggerDetailsRecord>;

  listTriggerExecutions?(params: {
    tenantUserId: string;
    triggerId: string;
    limit?: number;
    offset?: number;
  }): Promise<ListTriggerExecutionsResponse>;
}

export interface UseKronosLegacyArgs {
  ops: KronosTriggerOps;
  tenantUserId: string;
}

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export interface UseKronosResult {
  // -- Triggers --
  triggers: TriggerRecord[] | null;
  triggersLoading: boolean;
  triggersError: string | null;
  refreshTriggers: () => Promise<void>;
  getTriggerDetails: (params: { triggerId: string }) => Promise<TriggerDetailsRecord>;
  listTriggerExecutions: (params: {
    triggerId: string;
    limit?: number;
    offset?: number;
  }) => Promise<ListTriggerExecutionsResponse>;

  createNlTrigger: (params: {
    title: string;
    nl: string;
    actionDescription: string;
    /** Where Kronos delivers trigger events (your app’s choice; often from server env). */
    webhookUrl: string;
    webhookSecret: string;
  }) => Promise<{ triggerId: string | null }>;
  createLoading: boolean;
  createError: string | null;

  updateTrigger: (params: {
    triggerId: string;
    title?: string | null;
    actionDescription?: string;
    triggerSpec?: Record<string, unknown>;
    status?: string;
    metadata?: Record<string, unknown>;
  }) => Promise<UpdateTriggerResponse>;
  updateLoading: boolean;
  updateError: string | null;

  deleteTrigger: (params: { triggerId: string }) => Promise<DeleteTriggerResponse>;
  deleteLoading: boolean;
  deleteError: string | null;

  // -- Memory stats --
  memoryStats: MemoryStatsResponse | null;
  memoryStatsLoading: boolean;
  memoryStatsError: string | null;
  refreshMemoryStats: () => Promise<void>;

  costSummary: CostSummaryResponse | null;
  costSummaryLoading: boolean;
  costSummaryError: string | null;
  refreshCostSummary: () => Promise<void>;
  costBreakdown: CostBreakdownResponse | null;
  costBreakdownLoading: boolean;
  costBreakdownError: string | null;
  refreshCostBreakdown: (days?: number) => Promise<void>;

  costUsageIngestAverages: CostUsageIngestAveragesResponse | null;
  costUsageIngestAveragesLoading: boolean;
  costUsageIngestAveragesError: string | null;
  /** @param options.days rolling window (default 30). @param options.allTime ignore days and use full history. */
  refreshCostUsageIngestAverages: (options?: {
    days?: number;
    allTime?: boolean;
  }) => Promise<void>;

  // -- Scopes --
  scopes: ScopeDetail[] | null;
  scopesLoading: boolean;
  scopesError: string | null;
  refreshScopes: () => Promise<void>;

  getMCPServer: (params: { serverId: string }) => Promise<GetMCPServerResponse>;
  connectMCPServer: (params: { serverId: string }) => Promise<ConnectMCPServerResponse>;

  createScope: (params: {
    name: string;
    include_query: string;
    description?: string;
  }) => Promise<{
    scope_id: string | null;
    backfill_job_id?: string;
    mcp_server_id?: string | null;
    mcp_server_error?: string | null;
  }>;
  createScopeLoading: boolean;
  createScopeError: string | null;

  updateScope: (params: {
    scopeId: string;
    patch: {
      name?: string;
      description?: string | null;
      include_query?: string;
      exclude_query?: string | null;
    };
  }) => Promise<UpdateScopeResponse>;
  updateScopeLoading: boolean;
  updateScopeError: string | null;

  refreshScope: (params: { scopeId: string }) => Promise<RefreshScopeResponse>;
  refreshScopeLoading: boolean;
  refreshScopeError: string | null;

  deleteScope: (params: { scopeId: string }) => Promise<{ deleted: boolean }>;
  deleteScopeLoading: boolean;
  deleteScopeError: string | null;

  // -- Skills --
  skills: SkillSummaryRecord[] | null;
  skillsLoading: boolean;
  skillsError: string | null;
  refreshSkills: () => Promise<void>;

  createSkill: (params: {
    name: string;
    description: string;
    instructions: string;
    files?: SkillFileInput[];
    metadata?: Record<string, unknown>;
  }) => Promise<{ skillId: string | null }>;
  createSkillLoading: boolean;
  createSkillError: string | null;

  readSkill: (params: {
    skillId: string;
    mode: SkillReadMode;
    files?: string[];
    fileContent?: SkillFileContentMode;
  }) => Promise<SkillManageResponse>;

  updateSkill: (params: {
    skillId: string;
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
  }) => Promise<SkillManageResponse>;
  updateSkillLoading: boolean;
  updateSkillError: string | null;

  deleteSkill: (params: { skillId: string }) => Promise<SkillManageResponse>;
  deleteSkillLoading: boolean;
  deleteSkillError: string | null;

  getContextGraph: () => Promise<ContextGraphSummaryResponse>;
  readContextGraph: (params?: { path?: string }) => Promise<ContextGraphReadResponse>;
}

export type UseKronosArgs = UseKronosLegacyArgs | undefined;

// ---------------------------------------------------------------------------
// Direct-fetch helper
// ---------------------------------------------------------------------------

async function directFetch<T>(
  baseUrl: string,
  token: string,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      (data && typeof data === 'object' && 'error' in data && typeof (data as any).error === 'string')
        ? (data as any).error
        : `Request failed with status ${res.status}`;
    throw new Error(msg);
  }

  return data as T;
}

function parseContextGraphProcedures(
  files: SkillFileRecord[],
): ContextGraphSummaryResponse['procedures'] {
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

/** Basename may use hyphens, underscores, or digits (L4 often uses snake_case slugs). */
const CONTEXT_GRAPH_PROCEDURE_PATH =
  /^procedures\/[a-zA-Z0-9][a-zA-Z0-9_.-]*\.md$/;

function assertReadableContextGraphPath(path: string): void {
  if (path === 'SKILL.md') return;
  if (CONTEXT_GRAPH_PROCEDURE_PATH.test(path)) return;
  throw new Error('Only SKILL.md or procedures/*.md paths are allowed');
}

// ---------------------------------------------------------------------------
// Hook implementation
// ---------------------------------------------------------------------------

export function useKronos(args?: UseKronosArgs): UseKronosResult {
  const ctx = useKronosContext();

  const isProvider = !!ctx && !args;
  const legacyArgs = args as UseKronosLegacyArgs | undefined;

  // --- Trigger state ---
  const [triggers, setTriggers] = useState<TriggerRecord[] | null>(null);
  const [triggersLoading, setTriggersLoading] = useState(true);
  const [triggersError, setTriggersError] = useState<string | null>(null);

  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // --- Memory stats state ---
  const [memoryStats, setMemoryStats] = useState<MemoryStatsResponse | null>(null);
  const [memoryStatsLoading, setMemoryStatsLoading] = useState(false);
  const [memoryStatsError, setMemoryStatsError] = useState<string | null>(null);

  // --- Cost summary state ---
  const [costSummary, setCostSummary] = useState<CostSummaryResponse | null>(null);
  const [costSummaryLoading, setCostSummaryLoading] = useState(false);
  const [costSummaryError, setCostSummaryError] = useState<string | null>(null);
  const [costBreakdown, setCostBreakdown] = useState<CostBreakdownResponse | null>(null);
  const [costBreakdownLoading, setCostBreakdownLoading] = useState(false);
  const [costBreakdownError, setCostBreakdownError] = useState<string | null>(null);
  const [costUsageIngestAverages, setCostUsageIngestAverages] =
    useState<CostUsageIngestAveragesResponse | null>(null);
  const [costUsageIngestAveragesLoading, setCostUsageIngestAveragesLoading] =
    useState(false);
  const [costUsageIngestAveragesError, setCostUsageIngestAveragesError] =
    useState<string | null>(null);

  // --- Scopes state ---
  const [scopes, setScopes] = useState<ScopeDetail[] | null>(null);
  const [scopesLoading, setScopesLoading] = useState(false);
  const [scopesError, setScopesError] = useState<string | null>(null);

  const [createScopeLoading, setCreateScopeLoading] = useState(false);
  const [createScopeError, setCreateScopeError] = useState<string | null>(null);

  const [updateScopeLoading, setUpdateScopeLoading] = useState(false);
  const [updateScopeError, setUpdateScopeError] = useState<string | null>(null);

  const [refreshScopeLoading, setRefreshScopeLoading] = useState(false);
  const [refreshScopeError, setRefreshScopeError] = useState<string | null>(null);

  const [deleteScopeLoading, setDeleteScopeLoading] = useState(false);
  const [deleteScopeError, setDeleteScopeError] = useState<string | null>(null);

  // --- Skills state ---
  const [skills, setSkills] = useState<SkillSummaryRecord[] | null>(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skillsError, setSkillsError] = useState<string | null>(null);

  const [createSkillLoading, setCreateSkillLoading] = useState(false);
  const [createSkillError, setCreateSkillError] = useState<string | null>(null);

  const [updateSkillLoading, setUpdateSkillLoading] = useState(false);
  const [updateSkillError, setUpdateSkillError] = useState<string | null>(null);

  const [deleteSkillLoading, setDeleteSkillLoading] = useState(false);
  const [deleteSkillError, setDeleteSkillError] = useState<string | null>(null);

  // =========================================================================
  // Triggers
  // =========================================================================

  const loadTriggers = useCallback(async () => {
    setTriggersLoading(true);
    setTriggersError(null);
    try {
      let response: ListTriggersResponse;

      if (isProvider && ctx?.token) {
        response = await directFetch<ListTriggersResponse>(
          ctx.baseUrl,
          ctx.token,
          '/v1/triggers',
        );
      } else if (legacyArgs) {
        response = await legacyArgs.ops.listTriggers({
          tenantUserId: legacyArgs.tenantUserId,
        });
      } else {
        throw new Error('useKronos: no KronosProvider and no ops provided');
      }

      setTriggers(Array.isArray(response.triggers) ? response.triggers : []);
    } catch (error: unknown) {
      setTriggersError(
        error instanceof Error ? error.message : 'Failed to load Kronos triggers',
      );
      setTriggers([]);
    } finally {
      setTriggersLoading(false);
    }
  }, [isProvider, ctx?.baseUrl, ctx?.token, legacyArgs?.ops, legacyArgs?.tenantUserId]);

  useEffect(() => {
    if (isProvider && !ctx?.isReady) return;
    void loadTriggers();
  }, [loadTriggers, isProvider, ctx?.isReady]);

  const refreshTriggers = useCallback(async () => {
    await loadTriggers();
  }, [loadTriggers]);

  const getTriggerDetails = useCallback(
    async (params: { triggerId: string }) => {
      if (isProvider && ctx?.token) {
        return directFetch<TriggerDetailsRecord>(
          ctx.baseUrl,
          ctx.token,
          `/v1/triggers/${encodeURIComponent(params.triggerId)}`,
        );
      }

      if (legacyArgs?.ops.getTriggerDetails) {
        return legacyArgs.ops.getTriggerDetails({
          tenantUserId: legacyArgs.tenantUserId,
          triggerId: params.triggerId,
        });
      }

      throw new Error('getTriggerDetails requires KronosProvider or ops.getTriggerDetails');
    },
    [
      isProvider,
      ctx?.baseUrl,
      ctx?.token,
      legacyArgs?.ops,
      legacyArgs?.ops.getTriggerDetails,
      legacyArgs?.tenantUserId,
    ],
  );

  const listTriggerExecutions = useCallback(
    async (params: { triggerId: string; limit?: number; offset?: number }) => {
      if (isProvider && ctx?.token) {
        const query = new URLSearchParams();
        if (typeof params.limit === 'number') {
          query.set('limit', String(params.limit));
        }
        if (typeof params.offset === 'number') {
          query.set('offset', String(params.offset));
        }

        const suffix = query.toString().length > 0 ? `?${query.toString()}` : '';
        return directFetch<ListTriggerExecutionsResponse>(
          ctx.baseUrl,
          ctx.token,
          `/v1/triggers/${encodeURIComponent(params.triggerId)}/executions${suffix}`,
        );
      }

      if (legacyArgs?.ops.listTriggerExecutions) {
        return legacyArgs.ops.listTriggerExecutions({
          tenantUserId: legacyArgs.tenantUserId,
          triggerId: params.triggerId,
          limit: params.limit,
          offset: params.offset,
        });
      }

      throw new Error(
        'listTriggerExecutions requires KronosProvider or ops.listTriggerExecutions',
      );
    },
    [
      isProvider,
      ctx?.baseUrl,
      ctx?.token,
      legacyArgs?.ops,
      legacyArgs?.ops.listTriggerExecutions,
      legacyArgs?.tenantUserId,
    ],
  );

  const createNlTrigger = useCallback(
    async (params: {
      title: string;
      nl: string;
      actionDescription: string;
      webhookUrl: string;
      webhookSecret: string;
    }) => {
      setCreateLoading(true);
      setCreateError(null);
      try {
        let triggerId: string | null = null;

        if (isProvider && ctx?.token) {
          const res = await directFetch<{ trigger_id?: string }>(
            ctx.baseUrl,
            ctx.token,
            '/v1/triggers',
            {
              method: 'POST',
              body: {
                trigger_type: 'nl_webhook',
                trigger_spec: { nl: params.nl },
                title: params.title.trim(),
                action_description: params.actionDescription,
                webhook_url: params.webhookUrl.trim(),
                webhook_secret: params.webhookSecret,
              },
            },
          );
          triggerId = res.trigger_id ?? null;
        } else if (legacyArgs) {
          const res = await legacyArgs.ops.createNlTrigger({
            tenantUserId: legacyArgs.tenantUserId,
            title: params.title,
            nl: params.nl,
            actionDescription: params.actionDescription,
            webhookUrl: params.webhookUrl,
            webhookSecret: params.webhookSecret,
          });
          triggerId = res.triggerId;
        } else {
          throw new Error('useKronos: no KronosProvider and no ops provided');
        }

        void loadTriggers();
        return { triggerId };
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to create Kronos trigger';
        setCreateError(message);
        return { triggerId: null };
      } finally {
        setCreateLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, legacyArgs?.ops, legacyArgs?.tenantUserId, loadTriggers],
  );

  const updateTrigger = useCallback(
    async (params: {
      triggerId: string;
      title?: string | null;
      actionDescription?: string;
      triggerSpec?: Record<string, unknown>;
      status?: string;
      metadata?: Record<string, unknown>;
    }) => {
      setUpdateLoading(true);
      setUpdateError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('updateTrigger requires KronosProvider');
        }

        const body: Record<string, unknown> = {};
        if (params.title !== undefined) {
          body.title = params.title;
        }
        if (params.actionDescription !== undefined) {
          body.action_description = params.actionDescription;
        }
        if (params.triggerSpec !== undefined) {
          body.trigger_spec = params.triggerSpec;
        }
        if (params.status !== undefined) {
          body.status = params.status;
        }
        if (params.metadata !== undefined) {
          body.metadata = params.metadata;
        }

        const res = await directFetch<UpdateTriggerResponse>(
          ctx.baseUrl,
          ctx.token,
          `/v1/triggers/${encodeURIComponent(params.triggerId)}`,
          {
            method: 'PUT',
            body,
          },
        );

        void loadTriggers();
        return res;
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to update trigger';
        setUpdateError(message);
        throw error;
      } finally {
        setUpdateLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, loadTriggers],
  );

  const deleteTriggerFn = useCallback(
    async (params: { triggerId: string }) => {
      setDeleteLoading(true);
      setDeleteError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('deleteTrigger requires KronosProvider');
        }

        const res = await directFetch<DeleteTriggerResponse>(
          ctx.baseUrl,
          ctx.token,
          `/v1/triggers/${encodeURIComponent(params.triggerId)}`,
          { method: 'DELETE' },
        );

        void loadTriggers();
        return res;
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to delete trigger';
        setDeleteError(message);
        throw error;
      } finally {
        setDeleteLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, loadTriggers],
  );

  // =========================================================================
  // Memory stats
  // =========================================================================

  const loadMemoryStats = useCallback(async () => {
    if (!isProvider || !ctx?.token) return;
    setMemoryStatsLoading(true);
    setMemoryStatsError(null);
    try {
      const res = await directFetch<MemoryStatsResponse>(
        ctx.baseUrl,
        ctx.token,
        '/v1/memory-stats',
      );
      setMemoryStats(res);
    } catch (error: unknown) {
      setMemoryStatsError(
        error instanceof Error ? error.message : 'Failed to load memory stats',
      );
    } finally {
      setMemoryStatsLoading(false);
    }
  }, [isProvider, ctx?.baseUrl, ctx?.token]);

  const refreshMemoryStats = useCallback(async () => {
    await loadMemoryStats();
  }, [loadMemoryStats]);

  // =========================================================================
  // Cost summary
  // =========================================================================

  const loadCostSummary = useCallback(async () => {
    if (!isProvider || !ctx?.token) return;
    setCostSummaryLoading(true);
    setCostSummaryError(null);
    try {
      const res = await directFetch<CostSummaryResponse>(
        ctx.baseUrl,
        ctx.token,
        '/v1/costs/summary',
      );
      setCostSummary(res);
    } catch (error: unknown) {
      setCostSummaryError(
        error instanceof Error ? error.message : 'Failed to load cost summary',
      );
    } finally {
      setCostSummaryLoading(false);
    }
  }, [isProvider, ctx?.baseUrl, ctx?.token]);

  const refreshCostSummary = useCallback(async () => {
    await loadCostSummary();
  }, [loadCostSummary]);

  const loadCostBreakdown = useCallback(async (days = 7) => {
    if (!isProvider || !ctx?.token) return;
    setCostBreakdownLoading(true);
    setCostBreakdownError(null);
    try {
      const query = new URLSearchParams({ days: String(days) });
      const res = await directFetch<CostBreakdownResponse>(
        ctx.baseUrl,
        ctx.token,
        `/v1/costs/breakdown?${query.toString()}`,
      );
      setCostBreakdown(res);
    } catch (error: unknown) {
      setCostBreakdownError(
        error instanceof Error ? error.message : 'Failed to load cost breakdown',
      );
    } finally {
      setCostBreakdownLoading(false);
    }
  }, [isProvider, ctx?.baseUrl, ctx?.token]);

  const refreshCostBreakdown = useCallback(async (days = 7) => {
    await loadCostBreakdown(days);
  }, [loadCostBreakdown]);

  const loadCostUsageIngestAverages = useCallback(
    async (options?: { days?: number; allTime?: boolean }) => {
      if (!isProvider || !ctx?.token) return;
      setCostUsageIngestAveragesLoading(true);
      setCostUsageIngestAveragesError(null);
      try {
        const query = new URLSearchParams();
        if (options?.allTime) {
          query.set('days', 'all');
        } else if (typeof options?.days === 'number' && Number.isFinite(options.days)) {
          query.set('days', String(Math.trunc(options.days)));
        }
        const qs = query.toString();
        const path =
          qs.length > 0
            ? `/v1/costs/usage/ingest-averages?${qs}`
            : '/v1/costs/usage/ingest-averages';
        const res = await directFetch<CostUsageIngestAveragesResponse>(
          ctx.baseUrl,
          ctx.token,
          path,
        );
        setCostUsageIngestAverages(res);
      } catch (error: unknown) {
        setCostUsageIngestAveragesError(
          error instanceof Error ? error.message : 'Failed to load ingest usage averages',
        );
      } finally {
        setCostUsageIngestAveragesLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token],
  );

  const refreshCostUsageIngestAverages = useCallback(
    async (options?: { days?: number; allTime?: boolean }) => {
      await loadCostUsageIngestAverages(options);
    },
    [loadCostUsageIngestAverages],
  );

  // =========================================================================
  // Scopes
  // =========================================================================

  const loadScopes = useCallback(async () => {
    if (!isProvider || !ctx?.token) return;
    setScopesLoading(true);
    setScopesError(null);
    try {
      const res = await directFetch<ListScopesResponse>(
        ctx.baseUrl,
        ctx.token,
        '/v1/scopes',
      );
      setScopes(Array.isArray(res.scopes) ? res.scopes : []);
    } catch (error: unknown) {
      setScopesError(
        error instanceof Error ? error.message : 'Failed to load scopes',
      );
      setScopes([]);
    } finally {
      setScopesLoading(false);
    }
  }, [isProvider, ctx?.baseUrl, ctx?.token]);

  const refreshScopes = useCallback(async () => {
    await loadScopes();
  }, [loadScopes]);

  const getMCPServer = useCallback(
    async (params: { serverId: string }) => {
      if (!isProvider || !ctx?.token) {
        throw new Error('getMCPServer requires KronosProvider');
      }

      return directFetch<GetMCPServerResponse>(
        ctx.baseUrl,
        ctx.token,
        `/v1/mcp-servers/${encodeURIComponent(params.serverId)}`,
      );
    },
    [isProvider, ctx?.baseUrl, ctx?.token],
  );

  const connectMCPServer = useCallback(
    async (params: { serverId: string }) => {
      if (!isProvider || !ctx?.token) {
        throw new Error('connectMCPServer requires KronosProvider');
      }

      return directFetch<ConnectMCPServerResponse>(
        ctx.baseUrl,
        ctx.token,
        `/v1/mcp-servers/${encodeURIComponent(params.serverId)}/connect`,
        {
          method: 'POST',
          body: {},
        },
      );
    },
    [isProvider, ctx?.baseUrl, ctx?.token],
  );

  const createScope = useCallback(
    async (params: { name: string; include_query: string; description?: string }) => {
      setCreateScopeLoading(true);
      setCreateScopeError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('createScope requires KronosProvider');
        }

        const res = await directFetch<CreateScopeResponse>(
          ctx.baseUrl,
          ctx.token,
          '/v1/scopes',
          {
            method: 'POST',
            body: {
              name: params.name,
              include_query: params.include_query,
              description: params.description,
            },
          },
        );

        void loadScopes();
        if (res.mcp_server_error) {
          setCreateScopeError(res.mcp_server_error);
        }
        return {
          scope_id: res.scope_id ?? null,
          backfill_job_id: res.backfill_job_id,
          mcp_server_id: res.mcp_server_id ?? null,
          mcp_server_error: res.mcp_server_error ?? null,
        };
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to create scope';
        setCreateScopeError(message);
        return { scope_id: null, mcp_server_id: null, mcp_server_error: message };
      } finally {
        setCreateScopeLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, loadScopes],
  );

  const updateScopeFn = useCallback(
    async (params: {
      scopeId: string;
      patch: {
        name?: string;
        description?: string | null;
        include_query?: string;
        exclude_query?: string | null;
      };
    }) => {
      setUpdateScopeLoading(true);
      setUpdateScopeError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('updateScope requires KronosProvider');
        }

        const res = await directFetch<UpdateScopeResponse>(
          ctx.baseUrl,
          ctx.token,
          `/v1/scopes/${encodeURIComponent(params.scopeId)}`,
          {
            method: 'PATCH',
            body: params.patch,
          },
        );

        void loadScopes();
        return res;
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to update scope';
        setUpdateScopeError(message);
        throw error;
      } finally {
        setUpdateScopeLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, loadScopes],
  );

  const refreshScopeFn = useCallback(
    async (params: { scopeId: string }) => {
      setRefreshScopeLoading(true);
      setRefreshScopeError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('refreshScope requires KronosProvider');
        }

        const res = await directFetch<RefreshScopeResponse>(
          ctx.baseUrl,
          ctx.token,
          `/v1/scopes/${encodeURIComponent(params.scopeId)}/refresh`,
          {
            method: 'POST',
            body: {},
          },
        );

        void loadScopes();
        return res;
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to refresh scope';
        setRefreshScopeError(message);
        throw error;
      } finally {
        setRefreshScopeLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, loadScopes],
  );

  const deleteScopeFn = useCallback(
    async (params: { scopeId: string }) => {
      setDeleteScopeLoading(true);
      setDeleteScopeError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('deleteScope requires KronosProvider');
        }

        const res = await directFetch<{ deleted: boolean }>(
          ctx.baseUrl,
          ctx.token,
          `/v1/scopes/${encodeURIComponent(params.scopeId)}`,
          { method: 'DELETE' },
        );

        void loadScopes();
        return res;
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to delete scope';
        setDeleteScopeError(message);
        throw error;
      } finally {
        setDeleteScopeLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, loadScopes],
  );

  // =========================================================================
  // Skills
  // =========================================================================

  const refreshSkills = useCallback(async () => {
    setSkillsLoading(true);
    setSkillsError(null);
    try {
      if (!isProvider || !ctx?.token) {
        throw new Error('refreshSkills requires KronosProvider');
      }

      const res = await directFetch<SkillManageResponse>(
        ctx.baseUrl,
        ctx.token,
        '/v1/skills/manage',
        {
          method: 'POST',
          body: {
            operation: 'list',
          },
        },
      );

      setSkills(Array.isArray(res.skills) ? res.skills : []);
    } catch (error: unknown) {
      setSkillsError(
        error instanceof Error ? error.message : 'Failed to load skills',
      );
      setSkills([]);
    } finally {
      setSkillsLoading(false);
    }
  }, [isProvider, ctx?.baseUrl, ctx?.token]);

  const createSkill = useCallback(
    async (params: {
      name: string;
      description: string;
      instructions: string;
      files?: SkillFileInput[];
      metadata?: Record<string, unknown>;
    }) => {
      setCreateSkillLoading(true);
      setCreateSkillError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('createSkill requires KronosProvider');
        }

        const res = await directFetch<SkillManageResponse>(
          ctx.baseUrl,
          ctx.token,
          '/v1/skills/manage',
          {
            method: 'POST',
            body: {
              operation: 'create',
              name: params.name.trim(),
              description: params.description.trim(),
              instructions: params.instructions,
              files: params.files,
              metadata: params.metadata,
            },
          },
        );

        void refreshSkills();
        return { skillId: res.skill_id ?? null };
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to create skill';
        setCreateSkillError(message);
        return { skillId: null };
      } finally {
        setCreateSkillLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, refreshSkills],
  );

  const readSkill = useCallback(
    async (params: {
      skillId: string;
      mode: SkillReadMode;
      files?: string[];
      fileContent?: SkillFileContentMode;
    }) => {
      if (!isProvider || !ctx?.token) {
        throw new Error('readSkill requires KronosProvider');
      }

      return directFetch<SkillManageResponse>(
        ctx.baseUrl,
        ctx.token,
        '/v1/skills/manage',
        {
          method: 'POST',
          body: {
            operation: 'read',
            skill_id: params.skillId,
            mode: params.mode,
            files: params.files,
            fileContent: params.fileContent,
          },
        },
      );
    },
    [isProvider, ctx?.baseUrl, ctx?.token],
  );

  const updateSkill = useCallback(
    async (params: {
      skillId: string;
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
    }) => {
      setUpdateSkillLoading(true);
      setUpdateSkillError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('updateSkill requires KronosProvider');
        }

        const res = await directFetch<SkillManageResponse>(
          ctx.baseUrl,
          ctx.token,
          '/v1/skills/manage',
          {
            method: 'POST',
            body: {
              operation: 'update',
              skill_id: params.skillId,
              patch: params.patch,
            },
          },
        );

        void refreshSkills();
        return res;
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to update skill';
        setUpdateSkillError(message);
        throw error;
      } finally {
        setUpdateSkillLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, refreshSkills],
  );

  const deleteSkill = useCallback(
    async (params: { skillId: string }) => {
      setDeleteSkillLoading(true);
      setDeleteSkillError(null);
      try {
        if (!isProvider || !ctx?.token) {
          throw new Error('deleteSkill requires KronosProvider');
        }

        const res = await directFetch<SkillManageResponse>(
          ctx.baseUrl,
          ctx.token,
          '/v1/skills/manage',
          {
            method: 'POST',
            body: {
              operation: 'delete',
              skill_id: params.skillId,
            },
          },
        );

        void refreshSkills();
        return res;
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to delete skill';
        setDeleteSkillError(message);
        throw error;
      } finally {
        setDeleteSkillLoading(false);
      }
    },
    [isProvider, ctx?.baseUrl, ctx?.token, refreshSkills],
  );

  const getContextGraph = useCallback(async () => {
    if (!isProvider || !ctx?.token) {
      throw new Error('getContextGraph requires KronosProvider');
    }

    const listed = await directFetch<SkillManageResponse>(
      ctx.baseUrl,
      ctx.token,
      '/v1/skills/manage',
      {
        method: 'POST',
        body: {
          operation: 'list',
          include_internal: true,
        },
      },
    );

    const match = (listed.skills ?? []).find(
      (skill) => skill.name === INTERNAL_CONTEXT_GRAPH_SKILL_NAME,
    );

    if (!match?.skill_id) {
      return {
        skill_id: null,
        procedures: [],
      } satisfies ContextGraphSummaryResponse;
    }

    const treeResult = await directFetch<SkillManageResponse>(
      ctx.baseUrl,
      ctx.token,
      '/v1/skills/manage',
      {
        method: 'POST',
        body: {
          operation: 'read',
          skill_id: match.skill_id,
          mode: 'tree',
        },
      },
    );

    const procedurePaths = (treeResult.tree ?? [])
      .filter(
        (node) =>
          node.kind === 'file' &&
          node.path.startsWith('procedures/') &&
          node.path.endsWith('.md'),
      )
      .map((node) => node.path);

    if (procedurePaths.length === 0) {
      return {
        skill_id: match.skill_id,
        procedures: [],
      } satisfies ContextGraphSummaryResponse;
    }

    const filesResult = await directFetch<SkillManageResponse>(
      ctx.baseUrl,
      ctx.token,
      '/v1/skills/manage',
      {
        method: 'POST',
        body: {
          operation: 'read',
          skill_id: match.skill_id,
          mode: 'files',
          files: procedurePaths,
          fileContent: 'full',
        },
      },
    );

    return {
      skill_id: match.skill_id,
      procedures: parseContextGraphProcedures(filesResult.files ?? []),
    } satisfies ContextGraphSummaryResponse;
  }, [isProvider, ctx?.baseUrl, ctx?.token]);

  const readContextGraph = useCallback(
    async (params?: { path?: string }) => {
      if (!isProvider || !ctx?.token) {
        throw new Error('readContextGraph requires KronosProvider');
      }

      const requestedPath = params?.path?.trim() || 'SKILL.md';
      assertReadableContextGraphPath(requestedPath);

      const listed = await directFetch<SkillManageResponse>(
        ctx.baseUrl,
        ctx.token,
        '/v1/skills/manage',
        {
          method: 'POST',
          body: {
            operation: 'list',
            include_internal: true,
          },
        },
      );

      const match = (listed.skills ?? []).find(
        (skill) => skill.name === INTERNAL_CONTEXT_GRAPH_SKILL_NAME,
      );

      if (!match?.skill_id) {
        return {
          skill_id: null,
          path: requestedPath,
          content: null,
        } satisfies ContextGraphReadResponse;
      }

      if (requestedPath === 'SKILL.md') {
        const result = await directFetch<SkillManageResponse>(
          ctx.baseUrl,
          ctx.token,
          '/v1/skills/manage',
          {
            method: 'POST',
            body: {
              operation: 'read',
              skill_id: match.skill_id,
              mode: 'instructions',
            },
          },
        );

        return {
          skill_id: match.skill_id,
          path: 'SKILL.md',
          content: result.instructions ?? null,
        } satisfies ContextGraphReadResponse;
      }

      const result = await directFetch<SkillManageResponse>(
        ctx.baseUrl,
        ctx.token,
        '/v1/skills/manage',
        {
          method: 'POST',
          body: {
            operation: 'read',
            skill_id: match.skill_id,
            mode: 'files',
            files: [requestedPath],
            fileContent: 'full',
          },
        },
      );

      const file = (result.files ?? []).find(
        (entry) => entry.path === requestedPath,
      );

      return {
        skill_id: match.skill_id,
        path: requestedPath,
        content: file?.content ?? null,
      } satisfies ContextGraphReadResponse;
    },
    [isProvider, ctx?.baseUrl, ctx?.token],
  );

  // =========================================================================
  // Return
  // =========================================================================

  return {
    triggers,
    triggersLoading,
    triggersError,
    refreshTriggers,
    getTriggerDetails,
    listTriggerExecutions,

    createNlTrigger,
    createLoading,
    createError,

    updateTrigger,
    updateLoading,
    updateError,

    deleteTrigger: deleteTriggerFn,
    deleteLoading,
    deleteError,

    memoryStats,
    memoryStatsLoading,
    memoryStatsError,
    refreshMemoryStats,

    costSummary,
    costSummaryLoading,
    costSummaryError,
    refreshCostSummary,
    costBreakdown,
    costBreakdownLoading,
    costBreakdownError,
    refreshCostBreakdown,

    costUsageIngestAverages,
    costUsageIngestAveragesLoading,
    costUsageIngestAveragesError,
    refreshCostUsageIngestAverages,

    scopes,
    scopesLoading,
    scopesError,
    refreshScopes,

    getMCPServer,
    connectMCPServer,

    createScope,
    createScopeLoading,
    createScopeError,

    updateScope: updateScopeFn,
    updateScopeLoading,
    updateScopeError,

    refreshScope: refreshScopeFn,
    refreshScopeLoading,
    refreshScopeError,

    deleteScope: deleteScopeFn,
    deleteScopeLoading,
    deleteScopeError,

    skills,
    skillsLoading,
    skillsError,
    refreshSkills,

    createSkill,
    createSkillLoading,
    createSkillError,

    readSkill,

    updateSkill,
    updateSkillLoading,
    updateSkillError,

    deleteSkill,
    deleteSkillLoading,
    deleteSkillError,

    getContextGraph,
    readContextGraph,
  };
}
