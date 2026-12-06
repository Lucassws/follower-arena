import "server-only";
import { isPlatformId, PLATFORMS } from "@follower-arena/shared";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireAdmin } from "./auth";
import { getArena } from "./data/arena";

/** Resolve a arena da URL (/instagram/...). Só plataformas habilitadas existem no painel. */
export const loadArena = cache(async (platformParam: string) => {
  if (!isPlatformId(platformParam) || !PLATFORMS[platformParam].enabled) notFound();
  const { supabase, user } = await requireAdmin();
  const arena = await getArena(supabase, platformParam);
  if (!arena) notFound();
  return { supabase, user, arena, platform: PLATFORMS[platformParam] };
});
