/**
 * Tipos do banco (espelham supabase/migrations). Quando houver um projeto Supabase
 * conectado, podem ser regenerados com `supabase gen types typescript`.
 */
import type { PlatformId } from "@follower-arena/shared";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type FollowerStatus = "pending" | "active" | "inactive" | "excluded";
export type FollowerSource = "comment" | "direct_message" | "export_import" | "seed";
export type FollowerEventType = "joined" | "confirmed" | "left" | "rejoined" | "excluded" | "profile_updated";
export type EntryRequestStatus =
  | "received" | "dm_sent" | "confirmed" | "not_following" | "expired" | "failed" | "ignored";
export type MatchKind = "daily" | "manual" | "test";
export type MatchStatus = "scheduled" | "running" | "simulated" | "rendering" | "completed" | "failed";
export type RunStatus = "running" | "succeeded" | "partial" | "failed";
export type RenderStatus = "queued" | "rendering" | "uploading" | "completed" | "failed";
export type LogLevel = "debug" | "info" | "warn" | "error";
export type SyncKind = "comments_poll" | "follow_recheck" | "export_import" | "seed";
export type ConnectionStatus = "not_connected" | "connected" | "expired" | "error";

export interface AdminUserRow {
  user_id: string;
  email: string;
  created_at: string;
}

export interface SocialAccountRow {
  id: string;
  platform: PlatformId;
  handle: string;
  display_name: string | null;
  external_account_id: string | null;
  is_enabled: boolean;
  connection_status: ConnectionStatus;
  token_expires_at: string | null;
  /** A Meta liberou a permissão de publicar? null = ainda não conferido. */
  can_publish: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface FollowerRow {
  id: string;
  social_account_id: string;
  platform_user_id: string;
  username: string;
  display_name: string | null;
  avatar_source_url: string | null;
  avatar_path: string | null;
  avatar_updated_at: string | null;
  status: FollowerStatus;
  source: FollowerSource;
  follows_account: boolean | null;
  follow_checked_at: string | null;
  first_seen_at: string;
  last_seen_at: string;
  status_changed_at: string;
  excluded_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface FollowerEventRow {
  id: number;
  social_account_id: string;
  follower_id: string;
  event_type: FollowerEventType;
  details: Json;
  occurred_at: string;
}

export interface SyncRunRow {
  id: string;
  social_account_id: string;
  kind: SyncKind;
  trigger: "schedule" | "manual";
  status: RunStatus;
  idempotency_key: string | null;
  stats: Json;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface FollowerSnapshotRow {
  id: string;
  social_account_id: string;
  sync_run_id: string | null;
  source: FollowerSource;
  is_complete: boolean;
  captured_at: string;
  item_count: number;
  joined_count: number | null;
  reactivated_count: number | null;
  left_count: number | null;
  unchanged_count: number | null;
  applied_at: string | null;
  created_at: string;
}

export interface FollowerSnapshotItemRow {
  snapshot_id: string;
  social_account_id: string;
  platform_user_id: string;
  username: string;
  display_name: string | null;
  avatar_source_url: string | null;
}

export interface EntryRequestRow {
  id: string;
  social_account_id: string;
  follower_id: string | null;
  platform_user_id: string;
  username: string;
  comment_id: string | null;
  media_id: string | null;
  comment_text: string | null;
  status: EntryRequestStatus;
  attempts: number;
  last_error: string | null;
  dm_sent_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MatchRow {
  id: string;
  social_account_id: string;
  kind: MatchKind;
  match_date: string;
  seed: number;
  status: MatchStatus;
  participant_count: number;
  engine_version: string | null;
  settings_snapshot: Json;
  duration_ms: number | null;
  ticks: number | null;
  result_fingerprint: number | null;
  /** Partida gigante: lista congelada e classificação completa no Storage (bucket match-data). */
  roster_path: string | null;
  standings_path: string | null;
  error: string | null;
  started_at: string | null;
  simulated_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MatchParticipantRow {
  match_id: string;
  social_account_id: string;
  follower_id: string;
  slot: number;
  username_at_match: string;
  avatar_path_at_match: string | null;
  eliminated_order: number | null;
  eliminated_at_ms: number | null;
  final_position: number | null;
  elimination_cause: "fell" | "spike" | "knockout" | null;
}

export interface MatchResultRow {
  match_id: string;
  social_account_id: string;
  position: 1 | 2 | 3;
  follower_id: string;
  username: string;
  recorded_at: string;
}

export interface RenderJobRow {
  id: string;
  social_account_id: string;
  match_id: string;
  status: RenderStatus;
  attempts: number;
  max_attempts: number;
  width: number;
  height: number;
  video_path: string | null;
  video_bytes: number | null;
  duration_ms: number | null;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApplicationSettingsRow {
  social_account_id: string;
  automation_enabled: boolean;
  /** Posta o vídeo da partida do dia no Instagram sozinho. */
  auto_publish: boolean;
  match_time: string;
  timezone: string;
  max_participants: number;
  game_speed: number;
  obstacle_count: number;
  sound_enabled: boolean;
  sound_volume: number;
  video_duration_seconds: number;
  label_threshold: number;
  visual_theme: "default" | "theme";
  entry_keyword: string;
  intro_text: string;
  champion_text: string;
  outro_text: string;
  entry_dm_text: string;
  entry_confirmed_text: string;
  entry_not_following_text: string;
  updated_at: string;
  updated_by: string | null;
}

export interface AutomationLogRow {
  id: number;
  social_account_id: string | null;
  source: string;
  level: LogLevel;
  message: string;
  context: Json;
  sync_run_id: string | null;
  match_id: string | null;
  created_at: string;
}

export type JobKind = "daily_match" | "manual_match" | "render_video" | "publish_instagram";
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface JobRow {
  id: string;
  social_account_id: string;
  kind: JobKind;
  status: JobStatus;
  idempotency_key: string;
  payload: Json;
  match_id: string | null;
  run_at: string;
  attempts: number;
  max_attempts: number;
  locked_by: string | null;
  locked_at: string | null;
  heartbeat_at: string | null;
  last_error: string | null;
  requested_by: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface WorkerStatusRow {
  worker_id: string;
  hostname: string;
  version: string | null;
  started_at: string;
  last_seen_at: string;
  current_job_id: string | null;
  activity: string | null;
}

export interface InstagramCredentialsRow {
  social_account_id: string;
  ig_user_id: string;
  username: string;
  access_token: string;
  scopes: string[];
  /** Vazio = não vence (login unificado com validade "Nunca"). */
  expires_at: string | null;
  refreshed_at: string;
  created_at: string;
  updated_at: string;
}

/** Reel da partida do dia: no máximo um por arena e data. */
export interface InstagramPostRow {
  id: string;
  social_account_id: string;
  match_date: string;
  match_id: string | null;
  status: "publishing" | "published" | "failed";
  container_id: string | null;
  media_id: string | null;
  permalink: string | null;
  error: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export type InboundEventStatus = "pending" | "processing" | "done" | "failed" | "ignored";

export interface InstagramEventRow {
  id: string;
  social_account_id: string;
  event_key: string;
  kind: "comment" | "message";
  sender_id: string;
  payload: Json;
  status: InboundEventStatus;
  attempts: number;
  last_error: string | null;
  next_attempt_at: string;
  locked_at: string | null;
  received_at: string;
  processed_at: string | null;
}

/** Insert = campos obrigatórios + opcionais (com default no banco). */
type Insertable<Row, Required extends keyof Row> = Pick<Row, Required> & Partial<Omit<Row, Required>>;

/** Achata interfaces em tipos-objeto (o supabase-js exige linhas indexáveis por string). */
type Plain<T> = { [K in keyof T]: T[K] };

type Table<Row, Insert> = {
  Row: Plain<Row>;
  Insert: Plain<Insert>;
  Update: Plain<Partial<Row>>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      admin_users: Table<AdminUserRow, Insertable<AdminUserRow, "user_id" | "email">>;
      social_accounts: Table<SocialAccountRow, Insertable<SocialAccountRow, "platform" | "handle">>;
      followers: Table<
        FollowerRow,
        Insertable<FollowerRow, "social_account_id" | "platform_user_id" | "username" | "source">
      >;
      follower_events: Table<
        FollowerEventRow,
        Insertable<Omit<FollowerEventRow, "id">, "social_account_id" | "follower_id" | "event_type">
      >;
      sync_runs: Table<SyncRunRow, Insertable<SyncRunRow, "social_account_id" | "kind">>;
      follower_snapshots: Table<FollowerSnapshotRow, Insertable<FollowerSnapshotRow, "social_account_id" | "source">>;
      follower_snapshot_items: Table<
        FollowerSnapshotItemRow,
        Insertable<FollowerSnapshotItemRow, "snapshot_id" | "social_account_id" | "platform_user_id" | "username">
      >;
      entry_requests: Table<
        EntryRequestRow,
        Insertable<EntryRequestRow, "social_account_id" | "platform_user_id" | "username">
      >;
      matches: Table<MatchRow, Insertable<MatchRow, "social_account_id" | "match_date" | "seed">>;
      match_participants: Table<
        MatchParticipantRow,
        Insertable<MatchParticipantRow, "match_id" | "social_account_id" | "follower_id" | "slot" | "username_at_match">
      >;
      match_results: Table<
        MatchResultRow,
        Insertable<MatchResultRow, "match_id" | "social_account_id" | "position" | "follower_id" | "username">
      >;
      render_jobs: Table<RenderJobRow, Insertable<RenderJobRow, "social_account_id" | "match_id">>;
      application_settings: Table<ApplicationSettingsRow, Insertable<ApplicationSettingsRow, "social_account_id">>;
      automation_logs: Table<
        AutomationLogRow,
        Insertable<Omit<AutomationLogRow, "id">, "source" | "message">
      >;
      jobs: Table<JobRow, Insertable<JobRow, "social_account_id" | "kind" | "idempotency_key">>;
      worker_status: Table<WorkerStatusRow, Insertable<WorkerStatusRow, "worker_id" | "hostname">>;
      instagram_credentials: Table<
        InstagramCredentialsRow,
        Insertable<InstagramCredentialsRow, "social_account_id" | "ig_user_id" | "username" | "access_token">
      >;
      instagram_posts: Table<InstagramPostRow, Insertable<InstagramPostRow, "social_account_id" | "match_date">>;
      instagram_events: Table<
        InstagramEventRow,
        Insertable<InstagramEventRow, "social_account_id" | "event_key" | "kind" | "sender_id" | "payload">
      >;
    };
    Views: { [_ in never]: never };
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      apply_follower_snapshot: {
        Args: { p_snapshot_id: string; p_max_removal_ratio?: number };
        Returns: { joined: number; reactivated: number; left_count: number; unchanged: number }[];
      };
      arena_daily_activity: {
        Args: { p_social_account_id: string; p_days?: number; p_timezone?: string };
        Returns: { day: string; joined: number; left_count: number }[];
      };
      arena_status_counts: {
        Args: { p_social_account_id: string };
        Returns: { status: FollowerStatus; total: number }[];
      };
      start_match: {
        Args: { p_match_id: string; p_participants: Json; p_engine_version: string };
        Returns: number;
      };
      start_match_large: {
        Args: { p_match_id: string; p_count: number; p_roster_path: string; p_engine_version: string };
        Returns: number;
      };
      record_match_outcome_large: {
        Args: {
          p_match_id: string;
          p_engine_version: string;
          p_ticks: number;
          p_duration_ms: number;
          p_fingerprint: number;
          p_top: Json;
          p_standings_path: string;
        };
        Returns: string;
      };
      record_match_outcome: {
        Args: {
          p_match_id: string;
          p_engine_version: string;
          p_ticks: number;
          p_duration_ms: number;
          p_fingerprint: number;
          p_standings: Json;
        };
        Returns: string;
      };
      enqueue_job: {
        Args: {
          p_social_account_id: string;
          p_kind: JobKind;
          p_idempotency_key: string;
          p_payload?: Json;
          p_run_at?: string;
          p_max_attempts?: number;
          p_match_id?: string;
          p_requested_by?: string;
        };
        Returns: string;
      };
      claim_job: { Args: { p_worker_id: string; p_stale_seconds?: number }; Returns: JobRow[] };
      heartbeat_job: { Args: { p_job_id: string; p_worker_id: string }; Returns: boolean };
      finish_job: {
        Args: {
          p_job_id: string;
          p_worker_id: string;
          p_ok: boolean;
          p_error?: string;
          p_match_id?: string;
          p_payload?: Json;
        };
        Returns: JobStatus | null;
      };
      worker_heartbeat: {
        Args: { p_worker_id: string; p_hostname: string; p_version: string; p_job_id?: string; p_activity?: string };
        Returns: undefined;
      };
      request_match_now: { Args: { p_social_account_id: string }; Returns: string };
      request_match: { Args: { p_social_account_id: string; p_mode: "test" | "daily"; p_replace?: boolean }; Returns: string };
      request_video_retry: { Args: { p_match_id: string }; Returns: string };
      public_arena_matches: {
        Args: { p_platform?: PlatformId; p_limit?: number; p_offset?: number };
        Returns: {
          match_date: string;
          participant_count: number;
          duration_ms: number | null;
          champion: string | null;
          champion_avatar: string | null;
          total: number;
        }[];
      };
      public_arena_match: {
        Args: { p_platform?: PlatformId; p_date?: string | null };
        Returns: {
          match_date: string;
          participant_count: number;
          duration_ms: number | null;
          stored_count: number;
          prev_date: string | null;
          next_date: string | null;
          handle: string;
          keyword: string | null;
        }[];
      };
      public_arena_ranking: {
        Args: { p_platform: PlatformId; p_date: string; p_search?: string | null; p_limit?: number; p_offset?: number };
        Returns: {
          final_position: number | null;
          username: string | null;
          avatar_path: string | null;
          elimination_cause: string | null;
          eliminated_at_ms: number | null;
          total: number;
        }[];
      };
      track_page_view: {
        Args: {
          p_page: "ranking" | "day" | "history";
          p_path: string;
          p_visitor: string;
          p_entry?: boolean;
          p_source?: string | null;
          p_device?: "mobile" | "desktop";
          p_searched?: boolean;
        };
        Returns: undefined;
      };
      ranking_view_daily: {
        Args: { p_days?: number; p_timezone?: string };
        Returns: { day: string; views: number; visits: number; visitors: number; searches: number }[];
      };
      ranking_view_breakdown: {
        Args: { p_days?: number; p_timezone?: string };
        Returns: { dimension: "source" | "page" | "device" | "match"; key: string; views: number }[];
      };
      public_arena_theme: { Args: { p_platform?: PlatformId }; Returns: "default" | "theme" | null };
      public_arena_champions: {
        Args: { p_platform?: PlatformId; p_limit?: number };
        Returns: { username: string; avatar_path: string | null; wins: number; podiums: number; last_win: string | null }[];
      };
      ig_claim_events: { Args: { p_ids?: string[]; p_limit?: number }; Returns: InstagramEventRow[] };
      ig_finish_event: {
        Args: { p_id: string; p_ok: boolean; p_error?: string; p_ignored?: boolean };
        Returns: InboundEventStatus | null;
      };
      ig_register_comment: {
        Args: {
          p_social_account_id: string;
          p_comment_id: string;
          p_media_id: string;
          p_user_id: string;
          p_username: string;
          p_text: string;
        };
        Returns: { entry_id: string; action: "send_dm" | "already_active" | "excluded" | "ignore" | "duplicate" }[];
      };
      ig_mark_dm: { Args: { p_entry_id: string; p_ok: boolean; p_error?: string }; Returns: undefined };
      ig_message_intent: {
        Args: { p_social_account_id: string; p_user_id: string; p_has_keyword: boolean };
        Returns: "entry" | "active" | "excluded" | "none";
      };
      ig_confirm_entry: {
        Args: {
          p_social_account_id: string;
          p_user_id: string;
          p_username: string;
          p_display_name: string;
          p_follows: boolean;
          p_avatar_path?: string;
          p_avatar_source_url?: string;
          p_from_recheck?: boolean;
        };
        Returns: {
          result: "confirmed" | "not_following" | "excluded" | "unknown";
          follower_id: string | null;
          old_avatar_path: string | null;
        }[];
      };
      ig_leave: { Args: { p_social_account_id: string; p_user_id: string }; Returns: string | null };
      admin_erase_follower: { Args: { p_follower_id: string }; Returns: string[] };
      reset_seed_data: { Args: { p_social_account_id: string }; Returns: string[] };
    };
    Enums: {
      platform: PlatformId;
      follower_status: FollowerStatus;
      follower_source: FollowerSource;
      follower_event_type: FollowerEventType;
      entry_request_status: EntryRequestStatus;
      match_kind: MatchKind;
      match_status: MatchStatus;
      run_status: RunStatus;
      render_status: RenderStatus;
      log_level: LogLevel;
      job_kind: JobKind;
      job_status: JobStatus;
      inbound_event_status: InboundEventStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
