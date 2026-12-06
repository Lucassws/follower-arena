import "server-only";
import type {
  ApplicationSettingsRow,
  Database,
  FollowerStatus,
  SocialAccountRow,
} from "@follower-arena/database";
import { nextMatchAt, type PlatformId } from "@follower-arena/shared";
import { TZDate } from "@date-fns/tz";
import { startOfDay } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Db = SupabaseClient<Database>;

export interface Arena {
  account: SocialAccountRow;
  settings: ApplicationSettingsRow;
}

/** Lança em caso de erro; sem erro, o supabase-js sempre devolve dados (exceto maybeSingle). */
type Result = { data: unknown; error: { message: string } | null };

function must<R extends Result>(result: R): NonNullable<R["data"]> {
  if (result.error) throw new Error(result.error.message);
  return result.data as NonNullable<R["data"]>;
}

function maybe<R extends Result>(result: R): NonNullable<R["data"]> | null {
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? null) as NonNullable<R["data"]> | null;
}

export async function getArena(db: Db, platform: PlatformId): Promise<Arena | null> {
  const account = maybe(await db.from("social_accounts").select("*").eq("platform", platform).maybeSingle());
  if (!account) return null;
  const settings = must(
    await db.from("application_settings").select("*").eq("social_account_id", account.id).single(),
  );
  return { account, settings };
}

export function startOfTodayIso(timeZone: string): string {
  return new Date(startOfDay(new TZDate(Date.now(), timeZone)).getTime()).toISOString();
}

export interface ArenaOverview {
  counts: Record<FollowerStatus, number>;
  joinedToday: number;
  leftToday: number;
  lastSync: { status: string; finished_at: string | null; started_at: string; kind: string } | null;
  nextMatch: { date: string; at: Date } | null;
  errors24h: number;
  latestWinners: Array<{ match_date: string; position: number; username: string; follower_id: string }>;
}

export async function getArenaOverview(db: Db, arena: Arena): Promise<ArenaOverview> {
  const id = arena.account.id;
  const tz = arena.settings.timezone;
  const today = startOfTodayIso(tz);
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();

  const [statusRows, joined, left, lastSync, errors, recentMatches] = await Promise.all([
    db.rpc("arena_status_counts", { p_social_account_id: id }),
    db
      .from("follower_events")
      .select("*", { count: "exact", head: true })
      .eq("social_account_id", id)
      .in("event_type", ["joined", "rejoined", "confirmed"])
      .gte("occurred_at", today),
    db
      .from("follower_events")
      .select("*", { count: "exact", head: true })
      .eq("social_account_id", id)
      .in("event_type", ["left", "excluded"])
      .gte("occurred_at", today),
    db
      .from("sync_runs")
      .select("status, finished_at, started_at, kind")
      .eq("social_account_id", id)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("automation_logs")
      .select("*", { count: "exact", head: true })
      .eq("social_account_id", id)
      .eq("level", "error")
      .gte("created_at", dayAgo),
    db
      .from("matches")
      .select("id, match_date, status, kind")
      .eq("social_account_id", id)
      .order("match_date", { ascending: false })
      .limit(10),
  ]);

  const counts: Record<FollowerStatus, number> = { pending: 0, active: 0, inactive: 0, excluded: 0 };
  for (const row of must(statusRows)) counts[row.status] = row.total;

  const matches = must(recentMatches);
  const played = new Set(
    matches.filter((m) => m.kind === "daily" && m.status !== "failed").map((m) => m.match_date),
  );
  const nextMatch = arena.settings.automation_enabled
    ? nextMatchAt(new Date(), arena.settings.match_time, { timeZone: tz, datesAlreadyPlayed: played })
    : null;

  // "Últimos vencedores": só partidas de verdade (teste não conta)
  const completedIds = matches.filter((m) => m.status === "completed" && m.kind !== "test").map((m) => m.id);
  let latestWinners: ArenaOverview["latestWinners"] = [];
  if (completedIds.length) {
    const lastId = completedIds[0]!;
    const results = must(
      await db.from("match_results").select("position, username, follower_id").eq("match_id", lastId).order("position"),
    );
    const date = matches.find((m) => m.id === lastId)!.match_date;
    latestWinners = results.map((r) => ({ ...r, match_date: date }));
  }

  return {
    counts,
    joinedToday: joined.count ?? 0,
    leftToday: left.count ?? 0,
    lastSync: maybe(lastSync),
    nextMatch,
    errors24h: errors.count ?? 0,
    latestWinners,
  };
}

export async function getDailyActivity(db: Db, arena: Arena, days = 30) {
  return must(
    await db.rpc("arena_daily_activity", {
      p_social_account_id: arena.account.id,
      p_days: days,
      p_timezone: arena.settings.timezone,
    }),
  );
}

export const PAGE_SIZE = 48;

export interface ParticipantFilters {
  q?: string;
  status?: FollowerStatus | "all";
  page?: number;
}

export async function listParticipants(db: Db, arena: Arena, filters: ParticipantFilters) {
  const page = Math.max(1, filters.page ?? 1);
  let query = db
    .from("followers")
    .select("id, username, display_name, avatar_path, status, source, first_seen_at, follows_account", {
      count: "exact",
    })
    .eq("social_account_id", arena.account.id);

  const status = filters.status ?? "active";
  if (status !== "all") query = query.eq("status", status);

  const q = filters.q?.trim().replace(/^@/, "");
  if (q) {
    // Escapa curingas do LIKE e caracteres especiais do filtro do PostgREST
    const safe = q.replace(/[%_\\]/g, (c) => `\\${c}`).replace(/[,()]/g, "");
    query = query.or(`username.ilike.%${safe}%,display_name.ilike.%${safe}%`);
  }

  const from = (page - 1) * PAGE_SIZE;
  const result = await query.order("username").range(from, from + PAGE_SIZE - 1);
  return { rows: must(result), total: result.count ?? 0, page, pageCount: Math.max(1, Math.ceil((result.count ?? 0) / PAGE_SIZE)) };
}
