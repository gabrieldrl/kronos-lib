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
  collection_ids: string[];
  name: string;
  description?: string;
}

export interface CreateMCPServerResponse {
  mcp_server_id: string;
  token: string;
  url: string;
}

export interface RotateMCPServerTokenRequest {
  app_id: string;
  tenant_user_id: string;
}

export interface RotateMCPServerTokenResponse {
  token: string;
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

export interface TriggerRecord {
  trigger_id: string;
  app_id: string;
  tenant_user_id: string;
  trigger_type: TriggerType;
  trigger_spec: Record<string, unknown>;
  webhook_url: string;
  action_description?: string | null;
  status?: string | null;
  last_triggered_at?: string | null;
  next_run_at?: string | null;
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
  // NL creation (LLM classification)
  trigger_description?: string;
  // Manual creation (bypass LLM)
  trigger_type?: TriggerType;
  trigger_spec?: Record<string, unknown>;
  next_run_at?: string;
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
  action_description?: string;
  status?: string;
  metadata?: Record<string, unknown>;
}

export interface UpdateTriggerResponse {
  success: boolean;
  trigger_id: string;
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
