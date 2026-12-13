import "server-only";
import { resolveTheme, type Theme } from "@follower-arena/shared";
import { cache } from "react";
import { createPublicClient } from "./supabase/public";

/**
 * Tema visual ligado agora ("Tema visual" nas Configurações, migration 14): o mesmo do vídeo.
 * Sem a migration ou sem Supabase, fica o visual normal.
 */
export const getVisualTheme = cache(async (): Promise<Theme> => {
  try {
    const { data, error } = await createPublicClient().rpc("public_arena_theme", { p_platform: "instagram" });
    if (!error) return resolveTheme(data);
  } catch {
    // sem Supabase configurado
  }
  return "default";
});
