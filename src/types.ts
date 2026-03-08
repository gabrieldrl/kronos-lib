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

export interface IngestRequest {
  app_id: string;
  tenant_user_id: string;
  source_type: string;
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
  /** Omit or pass [] for "all collections" (search whole memory). */
  collection_ids?: string[] | null;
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
  collection_ids: string[];
  tool_capabilities: MCPServerToolCapabilities;
}

export interface MCPServerDetails {
  mcp_server_id: string;
  app_id: string;
  tenant_user_id: string;
  collection_ids: string[];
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

export interface GetMCPServerResponse extends MCPServerDetails {}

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
  episode_count: number;
  chunk_count: number;
}

// =============================================================================
// Collections list API
// =============================================================================

export interface CollectionSummary {
  collection_id: string;
  name: string;
  episode_count: number;
}

export interface ListCollectionsResponse {
  collections: CollectionSummary[];
  count: number;
}

// =============================================================================
// Episodes list API (pagination, sort)
// =============================================================================

export type EpisodeSortBy = 'created_at' | 'ts' | 'eventDate';
export type EpisodeOrder = 'asc' | 'desc';

export interface EpisodeListItem {
  episode_id: string;
  overview: string;
  episode_type: string;
  ts: string | null;
  source_type: string | null;
  created_at: number | null;
  event_date: string | null;
}

export interface ListEpisodesResponse {
  episodes: EpisodeListItem[];
  next_offset: number | null;
}

// =============================================================================
// Query API
// =============================================================================

export interface QueryRequest {
  query: string;
  app_id: string;
  tenant_user_id: string;
  collection_ids: string[];
}

export interface EpisodeResult {
  episode_type: string;
  overview: string;
  ts: string | null;
  confidence: number;
  semantic_score: number;
}

export interface EntityResult {
  entity_type: string;
  name: string;
}

export interface AttributeResult {
  kind: string;
  value_raw: string;
  owner_type: string;
  owner_id: string;
}

export interface QueryResponse {
  episodes: EpisodeResult[];
  entities: EntityResult[];
  attributes: AttributeResult[];
  direct_answer?: string;
}

// =============================================================================
// Collections API
// =============================================================================

export interface CollectionSpec {
  name: string;
  include_query: string;
  exclude_query?: string;
  scope?: 'all' | 'episode';
  match_mode?: 'strict' | 'broad';
  time_range?: {
    start?: string;
    end?: string;
  };
  allowed_source_types?: string[] | 'all';
}

export interface CreateCollectionRequest {
  app_id: string;
  tenant_user_id: string;
  spec: CollectionSpec;
  created_by: string;
  description?: string;
}

export interface CreateCollectionResponse {
  collection_id: string;
  backfill_job_id: string;
}

export interface RefreshCollectionsRequest {
  app_id: string;
  tenant_user_id: string;
  episode_ids: string[];
  mode?: 'new_episodes_only';
}

export interface RefreshCollectionsResponse {
  accepted: boolean;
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

export interface TriggerRecord {
  trigger_id: string;
  app_id: string;
  tenant_user_id: string;
  trigger_type: TriggerType;
  trigger_spec: Record<string, unknown>;
  webhook_url: string;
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
}

export interface CreateTriggerRequest {
  app_id: string;
  tenant_user_id: string;
  webhook_url: string;
  webhook_secret: string;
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

export interface UpdateTriggerRequest {
  app_id: string;
  tenant_user_id: string;
  webhook_url?: string;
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
// Client configuration
// =============================================================================

export interface KronosClientConfig {
  /** App API key for Worker authentication (Bearer token) */
  apiKey: string;
  /** App ID - used for API key validation and request scoping */
  appId: string;
  /**
   * Note: Service URLs (Worker and Mastra) are hardcoded in the library.
   * These point to YOUR backend services and cannot be changed by users.
   * For different environments, URLs are set at library BUILD TIME.
   */
}
