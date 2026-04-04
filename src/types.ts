// =============================================================================
// Ingest API
// =============================================================================

export type IngestStatus =
  | 'queued'
  | 'chunking'
  | 'embedding'
  | 'processing'
  | 'complete'
  | 'failed';

export type IngestPriorityBand = 'low' | 'medium' | 'high';
export type IngestMemoryDisposition = 'requested' | 'skipped_by_request';

export interface IngestRequest {
  app_id: string;
  tenant_user_id: string;
  source_type: string;
  priority?: IngestPriorityBand;
  addToMemory?: boolean;
  content: {
    type: 'text';
    text: string;
  };
  metadata?: Record<string, unknown>;
}

export interface IngestResponse {
  ingest_id: string;
}

export interface IngestStatusResponse {
  ingest_id: string;
  tenant_user_id: string;
  status: IngestStatus;
  memory: {
    requested: boolean;
    disposition: IngestMemoryDisposition;
  };
  progress: {
    chunks_total: number;
    chunks_embedded: number;
    chunks_dispatched: number;
    jobs_accepted: number;
  };
  error: {
    code: string;
    message: string;
  } | null;
}

// =============================================================================
// MCP Server API
// =============================================================================

export interface CreateMCPServerRequest {
  app_id: string;
  tenant_user_id: string;
  /** Omit or pass [] for all-memory access. */
  scope_ids?: string[] | null;
  name: string;
  description?: string;
  options?: {
    /** Expose `search_skills` and `read_skill`. Defaults to true. */
    exposeSkillsTool?: boolean;
    /** Expose the read-only `context_graph` tool. Defaults to false. */
    exposeContextGraphTool?: boolean;
  };
}

export type MCPServerStatus = 'active' | 'disabled';

export interface MCPServerToolCapabilities {
  skills: boolean;
  context_graph: boolean;
}

export interface CreateMCPServerResponse {
  mcp_server_id: string;
  url: string;
  status: MCPServerStatus;
  name: string;
  description: string | null;
  scope_ids: string[];
  tool_capabilities: MCPServerToolCapabilities;
}

export interface MCPServerDetails {
  mcp_server_id: string;
  app_id: string;
  tenant_user_id: string;
  scope_ids: string[];
  status: MCPServerStatus;
  name: string;
  description: string | null;
  tool_capabilities: MCPServerToolCapabilities;
  created_at: string;
  updated_at: string;
}

export interface ListMCPServersResponse {
  servers: MCPServerDetails[];
  count: number;
}

export interface GetMCPServerResponse extends MCPServerDetails {
  url: string;
  access_token: string | null;
  expires_at: string | null;
}

export interface ConnectMCPServerRequest {
  app_id: string;
  tenant_user_id: string;
}

export interface UpdateMCPServerRequest {
  app_id: string;
  tenant_user_id: string;
  tool_capabilities: MCPServerToolCapabilities;
}

export interface ConnectMCPServerResponse {
  mcp_server_id: string;
  url: string;
  access_token: string;
  expires_at: string;
}

export interface RotateMCPServerTokenRequest {
  app_id: string;
  tenant_user_id: string;
}

export interface RotateMCPServerTokenResponse {
  token: string;
}

// =============================================================================
// Memory stats API
// =============================================================================

export interface MemoryStatsResponse {
  claim_count: number;
  observation_count: number;
  artifact_count: number;
  scope_count: number;
}

export interface CostSummaryResponse {
  app_id: string;
  tenant_user_id: string | null;
  total_cost_usd: number;
  total_run_count: number;
  priced_run_count: number;
  unpriced_run_count: number;
}

export interface CostBreakdownPoint {
  date: string;
  total_cost_usd: number;
  total_run_count: number;
}

export interface CostBreakdownResponse {
  app_id: string;
  tenant_user_id: string | null;
  days: number;
  points: CostBreakdownPoint[];
}

/** Averages per memory ingest (grouped by ingest_run_id on ai_stage_runs). */
export interface CostUsageIngestAveragesResponse {
  app_id: string;
  tenant_user_id: string | null;
  /** Rolling window length when filtered; null for all-time (days=0 or all). */
  days: number | null;
  ingest_run_count: number;
  avg_cost_usd_per_ingest_run: number;
  avg_input_tokens_per_ingest_run: number;
  avg_output_tokens_per_ingest_run: number;
  avg_total_tokens_per_ingest_run: number;
  avg_stage_runs_per_ingest: number;
}

export interface BillingUsageWebhookEventData {
  app_id: string;
  tenant_user_id: string;
  total_cost_usd: number;
  latest_run_cost_usd: number;
  updated_at: string;
}

export interface BillingUsageWebhookEvent {
  id: string;
  type: 'billing.usage.updated';
  created_at: string;
  data: BillingUsageWebhookEventData;
}

export interface GetBillingUsageWebhookResponse {
  app_id: string;
  configured: boolean;
  webhook_url: string | null;
  event_types: string[];
  status: 'active' | 'disabled' | null;
  updated_at: string | null;
}

export interface ConfigureBillingUsageWebhookRequest {
  app_id: string;
  webhook_url: string;
  webhook_secret: string;
  event_types?: Array<'billing.usage.updated'>;
  status?: 'active' | 'disabled';
}

export interface ConfigureBillingUsageWebhookResponse {
  app_id: string;
  webhook_url: string;
  event_types: string[];
  status: 'active' | 'disabled';
}

export interface DeleteBillingUsageWebhookResponse {
  deleted: boolean;
  app_id: string;
}

export interface ScratchsheetResponse {
  scratchsheet: string | null;
  updated_at: string | null;
}

// =============================================================================
// Scope list API
// =============================================================================

export interface ScopeSummary {
  scope_id: string;
  name: string;
  claim_count: number;
}

export interface ScopeDetail {
  scope_id: string;
  name: string;
  claim_count: number;
  mcp_server_ids: string[];
  include_query: string;
  exclude_query: string | null;
  match_mode: 'strict' | 'broad';
  allowed_source_types: string[] | null;
  time_start: string | null;
  time_end: string | null;
  description: string | null;
  created_by: string | null;
  last_refreshed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListScopesResponse {
  scopes: ScopeDetail[];
  count: number;
}

export interface GetScopeResponse {
  scope: ScopeDetail;
}

// =============================================================================
// Scope API
// =============================================================================

export interface ScopeSpec {
  name: string;
  include_query: string;
  exclude_query?: string;
  match_mode?: 'strict' | 'broad';
  time_range?: {
    start?: string;
    end?: string;
  };
  allowed_source_types?: string[] | 'all';
}

export interface CreateScopeRequest {
  app_id: string;
  tenant_user_id: string;
  spec: ScopeSpec;
  created_by: string;
  description?: string;
}

export interface CreateScopeResponse {
  scope_id: string;
  backfill_job_id: string;
  mcp_server_id?: string | null;
  mcp_server_error?: string | null;
}

export interface UpdateScopePatch {
  name?: string;
  description?: string | null;
  include_query?: string;
  exclude_query?: string | null;
  match_mode?: 'strict' | 'broad';
  time_range?: { start?: string; end?: string };
  allowed_source_types?: string[] | 'all';
}

export interface UpdateScopeResponse {
  scope_id: string;
  updated: boolean;
  backfill_job_id?: string;
}

export interface RefreshScopeResponse {
  accepted: boolean;
  scope_id: string;
  backfill_job_id: string;
}



// =============================================================================
// Triggers API
// =============================================================================

export type TriggerType = 'cron_recurring' | 'cron_oneoff' | 'nl_webhook';

export type OnTriggered =
  | {
      run: 'skill';
      skill_id: string;
      skill_version_id?: string | null;
    }
  | {
      run: 'freeform';
      freeform: string;
    };

export interface TriggerExecutionCounts {
  total_runs: number;
  successful_runs: number;
  failed_runs: number;
  running_runs: number;
}

export interface TriggerExecutionRecord {
  execution_id: string;
  trigger_id: string | null;
  app_id: string;
  tenant_user_id: string;
  status: 'running' | 'completed' | 'failed' | string;
  input_context?: Record<string, unknown> | null;
  webhook_response?: Record<string, unknown> | null;
  error_message?: string | null;
  error_stack?: string | null;
  started_at: string;
  completed_at?: string | null;
}

export interface TriggerRecord {
  trigger_id: string;
  app_id: string;
  tenant_user_id: string;
  trigger_type: TriggerType;
  trigger_spec: Record<string, unknown>;
  webhook_url: string;
  /** User-facing name for the automation. */
  title?: string | null;
  action_description?: string | null;
  skill_id?: string | null;
  skill_version_id?: string | null;
  status?: string | null;
  last_triggered_at?: string | null;
  next_run_at?: string | null;
  on_triggered?: OnTriggered | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string | null;
  updated_at?: string | null;
  execution_counts?: TriggerExecutionCounts | null;
}

export interface TriggerDetailsRecord extends TriggerRecord {
  execution_counts: TriggerExecutionCounts;
  recent_executions: TriggerExecutionRecord[];
}

export interface CreateTriggerRequest {
  app_id: string;
  tenant_user_id: string;
  webhook_url: string;
  webhook_secret: string;
  /** User-facing name for the automation (required for manual/NL triggers). */
  title?: string | null;
  action_description?: string;
  skill_id?: string;
  skill_version_id?: string;
  // NL creation (LLM classification)
  trigger_description?: string;
  // Manual creation (bypass LLM)
  trigger_type?: TriggerType;
  trigger_spec?: Record<string, unknown>;
  next_run_at?: string;
  on_triggered?: OnTriggered | null;
  metadata?: Record<string, unknown>;
}

export interface CreateTriggerResponse {
  accepted?: boolean;
  trigger_id?: string;
}

export interface ListTriggersResponse {
  triggers: TriggerRecord[];
}

export interface ListTriggerExecutionsResponse {
  executions: TriggerExecutionRecord[];
  count: number;
  limit: number;
  offset: number;
}

export interface UpdateTriggerRequest {
  app_id: string;
  tenant_user_id: string;
  webhook_url?: string;
  title?: string | null;
  trigger_type?: TriggerType;
  trigger_spec?: Record<string, unknown>;
  next_run_at?: string | null;
  action_description?: string;
  skill_id?: string | null;
  skill_version_id?: string | null;
  on_triggered?: OnTriggered | null;
  status?: string;
  metadata?: Record<string, unknown>;
}

export interface UpdateTriggerResponse {
  success: boolean;
  trigger_id: string;
}

export interface DeleteTriggerResponse {
  success: boolean;
}

// =============================================================================
// Skills API
// =============================================================================

export type SkillFileType = 'markdown-file' | 'script' | 'template';
export type SkillReadMode = 'metadata' | 'instructions' | 'full' | 'tree' | 'files';
export type SkillFileContentMode = 'metadata' | 'full';

export interface SkillFileInput {
  path: string;
  type: SkillFileType;
  content: string;
}

export interface SkillFileRecord {
  path: string;
  type: SkillFileType;
  checksum?: string;
  size_bytes?: number;
  content?: string;
}

export interface SkillTreeNode {
  path: string;
  kind: 'directory' | 'file';
  type?: SkillFileType;
  checksum?: string;
  size_bytes?: number;
}

export interface SkillMetadataRecord {
  skill_id: string;
  name: string;
  description: string;
  metadata?: Record<string, unknown>;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface SkillSummaryRecord {
  skill_id: string;
  name: string;
  description: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export type SkillManageParams =
  | {
      operation: 'create';
      tenant_user_id: string;
      name: string;
      description: string;
      instructions: string;
      files?: SkillFileInput[];
      metadata?: Record<string, unknown>;
      idempotencyKey?: string;
    }
  | {
      operation: 'list';
      tenant_user_id: string;
      include_internal?: boolean;
    }
  | {
      operation: 'read';
      tenant_user_id: string;
      skill_id: string;
      mode: SkillReadMode;
      files?: string[];
      fileContent?: SkillFileContentMode;
    }
  | {
      operation: 'update';
      tenant_user_id: string;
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
      tenant_user_id: string;
      skill_id: string;
    };

export interface SkillManageResponse {
  success?: boolean;
  operation: 'create' | 'list' | 'read' | 'update' | 'delete';
  mode?: SkillReadMode;
  skill_id?: string;
  skill?: SkillMetadataRecord;
  skills?: SkillSummaryRecord[];
  instructions?: string;
  files?: SkillFileRecord[];
  tree?: SkillTreeNode[];
  fileContent?: SkillFileContentMode;
  error?: string;
}

// =============================================================================
// Context graph API (read-only helpers built on top of skills)
// =============================================================================

export interface ContextGraphProcedureSummary {
  title: string;
  description: string;
  path: string;
}

export interface ContextGraphSummaryResponse {
  skill_id: string | null;
  procedures: ContextGraphProcedureSummary[];
}

export interface ContextGraphReadResponse {
  skill_id: string | null;
  path: string;
  content: string | null;
}

// =============================================================================
// Frontend tokens
// =============================================================================

export interface CreateFrontendTokenRequest {
  tenantUserId: string;
  ttlSeconds?: number;
  ops?: string[];
}

export interface CreateFrontendTokenResponse {
  token: string;
  expiresAt: string;
}

// =============================================================================
// Client configuration
// =============================================================================

export interface KronosClientConfig {
  /** App API key for Worker authentication (Bearer token) */
  apiKey: string;
  /** App ID - used for API key validation and request scoping */
  appId: string;
  /**
   * Override Worker URL (optional). If omitted, uses `KRONOS_OVERRIDE_WORKER_URL` then
   * `KRONOS_DEFAULT_WORKER_URL` from `@gdrl/kronos-lib`.
   */
  workerUrl?: string;
  /**
   * **Kronos/mastra** base URL (optional). Not mercury-mastra (:4001). If omitted, uses
   * `KRONOS_OVERRIDE_MASTRA_URL` then `KRONOS_DEFAULT_MASTRA_URL` from `@gdrl/kronos-lib`.
   */
  mastraUrl?: string;
}
