import "server-only";
import { createPublicClient } from "../supabase/public";

/** A página pública mostra a arena do Instagram. */
export const PUBLIC_PLATFORM = "instagram" as const;
export const RANKING_PAGE_SIZE = 100;
export const HISTORY_PAGE_SIZE = 30;

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export async function getPublicMatch(date: string | null) {
  const db = createPublicClient();
  const rows = check(await db.rpc("public_arena_match", { p_platform: PUBLIC_PLATFORM, p_date: date }));
  return rows[0] ?? null;
}

export async function getPublicRanking(date: string, search: string, page: number) {
  const db = createPublicClient();
  const rows = check(
    await db.rpc("public_arena_ranking", {
      p_platform: PUBLIC_PLATFORM,
      p_date: date,
      p_search: search || null,
      p_limit: RANKING_PAGE_SIZE,
      p_offset: (page - 1) * RANKING_PAGE_SIZE,
    }),
  );
  return { rows, total: Number(rows[0]?.total ?? 0) };
}

export async function getPublicMatches(limit: number, page = 1) {
  const db = createPublicClient();
  const rows = check(
    await db.rpc("public_arena_matches", { p_platform: PUBLIC_PLATFORM, p_limit: limit, p_offset: (page - 1) * limit }),
  );
  return { rows, total: Number(rows[0]?.total ?? 0) };
}

export async function getPublicChampions(limit = 10) {
  const db = createPublicClient();
  return check(await db.rpc("public_arena_champions", { p_platform: PUBLIC_PLATFORM, p_limit: limit }));
}
