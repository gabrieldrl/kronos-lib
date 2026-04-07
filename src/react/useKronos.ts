import { useCallback, useEffect, useMemo, useState } from 'react';
import { KronosUserClient } from '../oauth-client';
import type {
  ConnectMCPServerResponse,
  ContextGraphReadResponse,
  ContextGraphSummaryResponse,
  CostBreakdownResponse,
  CostSummaryResponse,
  KronosGrantLlmUsageResponse,
  CostUsageIngestAveragesResponse,
  DeleteTriggerResponse,
  GetMCPServerResponse,
  ListScopesResponse,
  ListTriggerExecutionsResponse,
  ListTriggersResponse,
  MemoryStatsResponse,
  ScopeDetail,
  SkillFileContentMode,
  SkillFileInput,
  SkillFileRecord,
  SkillManageResponse,
  SkillReadMode,
  SkillSummaryRecord,
  TriggerDetailsRecord,
  TriggerRecord,
  TriggerStatus,
  UpdateTriggerResponse,
  LLMChatParams,
  LLMChatResponse,
  LLMStreamChunk,
  WalletBalanceResponse,
  WalletTransactionsResponse,
} from '../types';
import { useKronosContext } from './KronosProvider';

export interface UseKronosResult {
  /** True when a valid Kronos token is available and the client is ready. */
  isConnected: boolean;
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
    status?: TriggerStatus;
    metadata?: Record<string, unknown>;
  }) => Promise<UpdateTriggerResponse>;
  updateLoading: boolean;
  updateError: string | null;
  deleteTrigger: (params: { triggerId: string }) => Promise<DeleteTriggerResponse>;
  deleteLoading: boolean;
  deleteError: string | null;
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
  refreshCostUsageIngestAverages: (options?: {
    days?: number;
    allTime?: boolean;
  }) => Promise<void>;
  grantLlmUsage: KronosGrantLlmUsageResponse | null;
  grantLlmUsageLoading: boolean;
  grantLlmUsageError: string | null;
  refreshGrantLlmUsage: (params?: { months?: number }) => Promise<void>;
  scopes: ScopeDetail[] | null;
  scopesLoading: boolean;
  scopesError: string | null;
  refreshScopes: () => Promise<void>;
  getMCPServer: (params: { serverId: string }) => Promise<GetMCPServerResponse>;
  connectMCPServer: (params: { serverId: string }) => Promise<ConnectMCPServerResponse>;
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
  llmChat: (params: LLMChatParams) => Promise<LLMChatResponse>;
  llmChatStream: (params: LLMChatParams) => AsyncGenerator<LLMStreamChunk>;
  walletBalance: WalletBalanceResponse | null;
  walletBalanceLoading: boolean;
  walletBalanceError: string | null;
  refreshWalletBalance: () => Promise<void>;
  getWalletTransactions: (params?: { limit?: number; offset?: number }) => Promise<WalletTransactionsResponse>;
}

const INTERNAL_CONTEXT_GRAPH_SKILL_NAME = '__internal_context_graph__';
const CONTEXT_GRAPH_PROCEDURE_PATH =
  /^procedures\/[a-zA-Z0-9][a-zA-Z0-9_.-]*\.md$/;

function assertReadableContextGraphPath(path: string): void {
  if (path === 'SKILL.md') return;
  if (CONTEXT_GRAPH_PROCEDURE_PATH.test(path)) return;
  throw new Error('Only SKILL.md or procedures/*.md paths are allowed');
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

function getRequiredClient(client: KronosUserClient | null): KronosUserClient {
  if (!client) {
    throw new Error('useKronos requires a ready KronosProvider');
  }
  return client;
}

export function useKronos(): UseKronosResult {
  const ctx = useKronosContext();
  const client = useMemo(() => {
    if (!ctx?.token) return null;
    return new KronosUserClient({
      accessToken: ctx.token,
      workerUrl: ctx.baseUrl,
      baseUrl: ctx.baseUrl,
    });
  }, [ctx?.baseUrl, ctx?.token]);

  const [triggers, setTriggers] = useState<TriggerRecord[] | null>(null);
  const [triggersLoading, setTriggersLoading] = useState(false);
  const [triggersError, setTriggersError] = useState<string | null>(null);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [memoryStats, setMemoryStats] = useState<MemoryStatsResponse | null>(null);
  const [memoryStatsLoading, setMemoryStatsLoading] = useState(false);
  const [memoryStatsError, setMemoryStatsError] = useState<string | null>(null);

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
  const [grantLlmUsage, setGrantLlmUsage] = useState<KronosGrantLlmUsageResponse | null>(null);
  const [grantLlmUsageLoading, setGrantLlmUsageLoading] = useState(false);
  const [grantLlmUsageError, setGrantLlmUsageError] = useState<string | null>(null);

  const [scopes, setScopes] = useState<ScopeDetail[] | null>(null);
  const [scopesLoading, setScopesLoading] = useState(false);
  const [scopesError, setScopesError] = useState<string | null>(null);

  const [skills, setSkills] = useState<SkillSummaryRecord[] | null>(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [createSkillLoading, setCreateSkillLoading] = useState(false);
  const [createSkillError, setCreateSkillError] = useState<string | null>(null);
  const [updateSkillLoading, setUpdateSkillLoading] = useState(false);
  const [updateSkillError, setUpdateSkillError] = useState<string | null>(null);
  const [deleteSkillLoading, setDeleteSkillLoading] = useState(false);
  const [deleteSkillError, setDeleteSkillError] = useState<string | null>(null);

  const loadTriggers = useCallback(async () => {
    if (!client) return;
    setTriggersLoading(true);
    setTriggersError(null);
    try {
      const response = await client.triggers.list();
      setTriggers(Array.isArray(response.triggers) ? response.triggers : []);
    } catch (error: unknown) {
      setTriggersError(error instanceof Error ? error.message : 'Failed to load Kronos automations');
      setTriggers([]);
    } finally {
      setTriggersLoading(false);
    }
  }, [client]);

  useEffect(() => {
    if (!ctx?.isReady || !client) return;
    void loadTriggers();
  }, [client, ctx?.isReady, loadTriggers]);

  const refreshTriggers = useCallback(async () => {
    await loadTriggers();
  }, [loadTriggers]);

  const getTriggerDetails = useCallback(
    async (params: { triggerId: string }) => getRequiredClient(client).triggers.get(params.triggerId),
    [client],
  );

  const listTriggerExecutions = useCallback(
    async (params: { triggerId: string; limit?: number; offset?: number }) =>
      getRequiredClient(client).triggers.listExecutions(params.triggerId, { limit: params.limit, offset: params.offset }),
    [client],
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
        const response = await getRequiredClient(client).triggers.schedule({
          type: 'nl_webhook',
          spec: { nl: params.nl },
          title: params.title.trim(),
          actionDescription: params.actionDescription,
          webhookUrl: params.webhookUrl.trim(),
          webhookSecret: params.webhookSecret,
        });
        void loadTriggers();
        return { triggerId: response.triggerId };
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to create Kronos automation';
        setCreateError(message);
        return { triggerId: null };
      } finally {
        setCreateLoading(false);
      }
    },
    [client, loadTriggers],
  );

  const updateTrigger = useCallback(
    async (params: {
      triggerId: string;
      title?: string | null;
      actionDescription?: string;
      triggerSpec?: Record<string, unknown>;
      status?: TriggerStatus;
      metadata?: Record<string, unknown>;
    }) => {
      setUpdateLoading(true);
      setUpdateError(null);
      try {
        const response = await getRequiredClient(client).triggers.update(params.triggerId, {
          title: params.title,
          actionDescription: params.actionDescription,
          spec: params.triggerSpec,
          status: params.status,
          metadata: params.metadata,
        });
        void loadTriggers();
        return response;
      } catch (error: unknown) {
        setUpdateError(error instanceof Error ? error.message : 'Failed to update automation');
        throw error;
      } finally {
        setUpdateLoading(false);
      }
    },
    [client, loadTriggers],
  );

  const deleteTrigger = useCallback(
    async (params: { triggerId: string }) => {
      setDeleteLoading(true);
      setDeleteError(null);
      try {
        const response = await getRequiredClient(client).triggers.delete(params.triggerId);
        void loadTriggers();
        return response;
      } catch (error: unknown) {
        setDeleteError(error instanceof Error ? error.message : 'Failed to delete automation');
        throw error;
      } finally {
        setDeleteLoading(false);
      }
    },
    [client, loadTriggers],
  );

  const loadMemoryStats = useCallback(async () => {
    if (!client) return;
    setMemoryStatsLoading(true);
    setMemoryStatsError(null);
    try {
      setMemoryStats(await client.memory.getStats());
    } catch (error: unknown) {
      setMemoryStatsError(error instanceof Error ? error.message : 'Failed to load memory stats');
    } finally {
      setMemoryStatsLoading(false);
    }
  }, [client]);

  const refreshMemoryStats = useCallback(async () => {
    await loadMemoryStats();
  }, [loadMemoryStats]);

  const loadCostSummary = useCallback(async () => {
    if (!client) return;
    setCostSummaryLoading(true);
    setCostSummaryError(null);
    try {
      setCostSummary(await client.costs.getSummary());
    } catch (error: unknown) {
      setCostSummaryError(error instanceof Error ? error.message : 'Failed to load cost summary');
    } finally {
      setCostSummaryLoading(false);
    }
  }, [client]);

  const refreshCostSummary = useCallback(async () => {
    await loadCostSummary();
  }, [loadCostSummary]);

  const loadCostBreakdown = useCallback(async (days = 7) => {
    if (!client) return;
    setCostBreakdownLoading(true);
    setCostBreakdownError(null);
    try {
      setCostBreakdown(await client.costs.getBreakdown({ days }));
    } catch (error: unknown) {
      setCostBreakdownError(error instanceof Error ? error.message : 'Failed to load cost breakdown');
    } finally {
      setCostBreakdownLoading(false);
    }
  }, [client]);

  const refreshCostBreakdown = useCallback(async (days = 7) => {
    await loadCostBreakdown(days);
  }, [loadCostBreakdown]);

  const loadCostUsageIngestAverages = useCallback(
    async (options?: { days?: number; allTime?: boolean }) => {
      if (!client) return;
      setCostUsageIngestAveragesLoading(true);
      setCostUsageIngestAveragesError(null);
      try {
        setCostUsageIngestAverages(await client.costs.getIngestAverages(options));
      } catch (error: unknown) {
        setCostUsageIngestAveragesError(
          error instanceof Error ? error.message : 'Failed to load ingest usage averages',
        );
      } finally {
        setCostUsageIngestAveragesLoading(false);
      }
    },
    [client],
  );

  const refreshCostUsageIngestAverages = useCallback(
    async (options?: { days?: number; allTime?: boolean }) => {
      await loadCostUsageIngestAverages(options);
    },
    [loadCostUsageIngestAverages],
  );

  const loadGrantLlmUsage = useCallback(async (params?: { months?: number }) => {
    if (!client) return;
    setGrantLlmUsageLoading(true);
    setGrantLlmUsageError(null);
    try {
      setGrantLlmUsage(await client.grant.getLlmUsage(params));
    } catch (error: unknown) {
      setGrantLlmUsageError(
        error instanceof Error ? error.message : 'Failed to load grant LLM usage',
      );
    } finally {
      setGrantLlmUsageLoading(false);
    }
  }, [client]);

  const refreshGrantLlmUsage = useCallback(async (params?: { months?: number }) => {
    await loadGrantLlmUsage(params);
  }, [loadGrantLlmUsage]);

  const loadScopes = useCallback(async () => {
    if (!client) return;
    setScopesLoading(true);
    setScopesError(null);
    try {
      const response: ListScopesResponse = await client.scopes.list();
      setScopes(Array.isArray(response.scopes) ? response.scopes : []);
    } catch (error: unknown) {
      setScopesError(error instanceof Error ? error.message : 'Failed to load scopes');
      setScopes([]);
    } finally {
      setScopesLoading(false);
    }
  }, [client]);

  const refreshScopes = useCallback(async () => {
    await loadScopes();
  }, [loadScopes]);

  const getMCPServer = useCallback(
    async (params: { serverId: string }) => getRequiredClient(client).mcp.getServer(params.serverId),
    [client],
  );

  const connectMCPServer = useCallback(
    async (params: { serverId: string }) => getRequiredClient(client).mcp.connect(params.serverId),
    [client],
  );

  const refreshSkills = useCallback(async () => {
    if (!client) return;
    setSkillsLoading(true);
    setSkillsError(null);
    try {
      const response = await client.skills.list();
      setSkills(Array.isArray(response.skills) ? response.skills : []);
    } catch (error: unknown) {
      setSkillsError(error instanceof Error ? error.message : 'Failed to load skills');
      setSkills([]);
    } finally {
      setSkillsLoading(false);
    }
  }, [client]);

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
        const response = await getRequiredClient(client).skills.create({
          name: params.name.trim(),
          description: params.description.trim(),
          instructions: params.instructions,
          files: params.files,
          metadata: params.metadata,
        });
        void refreshSkills();
        return { skillId: response.skill_id ?? null };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to create skill';
        setCreateSkillError(message);
        return { skillId: null };
      } finally {
        setCreateSkillLoading(false);
      }
    },
    [client, refreshSkills],
  );

  const readSkill = useCallback(
    async (params: {
      skillId: string;
      mode: SkillReadMode;
      files?: string[];
      fileContent?: SkillFileContentMode;
    }) =>
      getRequiredClient(client).skills.read({
        skill_id: params.skillId,
        mode: params.mode,
        files: params.files,
        fileContent: params.fileContent,
      }),
    [client],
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
        const response = await getRequiredClient(client).skills.update({
          skill_id: params.skillId,
          patch: params.patch,
        });
        void refreshSkills();
        return response;
      } catch (error: unknown) {
        setUpdateSkillError(error instanceof Error ? error.message : 'Failed to update skill');
        throw error;
      } finally {
        setUpdateSkillLoading(false);
      }
    },
    [client, refreshSkills],
  );

  const deleteSkill = useCallback(
    async (params: { skillId: string }) => {
      setDeleteSkillLoading(true);
      setDeleteSkillError(null);
      try {
        const response = await getRequiredClient(client).skills.delete(params.skillId);
        void refreshSkills();
        return response;
      } catch (error: unknown) {
        setDeleteSkillError(error instanceof Error ? error.message : 'Failed to delete skill');
        throw error;
      } finally {
        setDeleteSkillLoading(false);
      }
    },
    [client, refreshSkills],
  );

  const getContextGraph = useCallback(async () => {
    const browserClient = getRequiredClient(client);
    const listed = await browserClient.skills.list({ include_internal: true });
    const match = (listed.skills ?? []).find(
      (skill) => skill.name === INTERNAL_CONTEXT_GRAPH_SKILL_NAME,
    );

    if (!match?.skill_id) {
      return {
        skill_id: null,
        procedures: [],
      } satisfies ContextGraphSummaryResponse;
    }

    const treeResult = await browserClient.skills.read({
      skill_id: match.skill_id,
      mode: 'tree',
    });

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

    const filesResult = await browserClient.skills.read({
      skill_id: match.skill_id,
      mode: 'files',
      files: procedurePaths,
      fileContent: 'full',
    });

    return {
      skill_id: match.skill_id,
      procedures: parseContextGraphProcedures(filesResult.files ?? []),
    } satisfies ContextGraphSummaryResponse;
  }, [client]);

  const readContextGraph = useCallback(
    async (params?: { path?: string }) => {
      const browserClient = getRequiredClient(client);
      const requestedPath = params?.path?.trim() || 'SKILL.md';
      assertReadableContextGraphPath(requestedPath);

      const listed = await browserClient.skills.list({ include_internal: true });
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
        const result = await browserClient.skills.read({
          skill_id: match.skill_id,
          mode: 'instructions',
        });

        return {
          skill_id: match.skill_id,
          path: 'SKILL.md',
          content: result.instructions ?? null,
        } satisfies ContextGraphReadResponse;
      }

      const result = await browserClient.skills.read({
        skill_id: match.skill_id,
        mode: 'files',
        files: [requestedPath],
        fileContent: 'full',
      });

      const file = (result.files ?? []).find((entry) => entry.path === requestedPath);

      return {
        skill_id: match.skill_id,
        path: requestedPath,
        content: file?.content ?? null,
      } satisfies ContextGraphReadResponse;
    },
    [client],
  );

  const llmChat = useCallback(
    (params: LLMChatParams) => getRequiredClient(client).llm.chat(params),
    [client],
  );

  const llmChatStream = useCallback(
    (params: LLMChatParams) => getRequiredClient(client).llm.chatStream(params),
    [client],
  );

  // ---------------------------------------------------------------------------
  // Wallet
  // ---------------------------------------------------------------------------
  const [walletBalance, setWalletBalance] = useState<WalletBalanceResponse | null>(null);
  const [walletBalanceLoading, setWalletBalanceLoading] = useState(false);
  const [walletBalanceError, setWalletBalanceError] = useState<string | null>(null);

  const refreshWalletBalance = useCallback(async () => {
    if (!client) return;
    setWalletBalanceLoading(true);
    setWalletBalanceError(null);
    try {
      const result = await client.wallet.getBalance();
      setWalletBalance(result);
    } catch (err) {
      setWalletBalanceError(err instanceof Error ? err.message : String(err));
    } finally {
      setWalletBalanceLoading(false);
    }
  }, [client]);

  const getWalletTransactions = useCallback(
    (params?: { limit?: number; offset?: number }) =>
      getRequiredClient(client).wallet.getTransactions(params),
    [client],
  );

  useEffect(() => {
    refreshWalletBalance();
  }, [refreshWalletBalance]);

  return {
    isConnected: !!client,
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
    deleteTrigger,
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
    grantLlmUsage,
    grantLlmUsageLoading,
    grantLlmUsageError,
    refreshGrantLlmUsage,
    scopes,
    scopesLoading,
    scopesError,
    refreshScopes,
    getMCPServer,
    connectMCPServer,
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
    llmChat,
    llmChatStream,
    walletBalance,
    walletBalanceLoading,
    walletBalanceError,
    refreshWalletBalance,
    getWalletTransactions,
  };
}
