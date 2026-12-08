import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@follower-arena/database";
import { publicEnv } from "../env";

/**
 * Cliente sem login (chave pública, sem cookie) para as páginas abertas ao público.
 * O papel "anon" não lê nenhuma tabela: só as funções public_arena_* (migration 12).
 */
export function createPublicClient() {
  const { url, anonKey } = publicEnv();
  if (!url || !anonKey) throw new Error("Supabase não configurado");
  return createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
