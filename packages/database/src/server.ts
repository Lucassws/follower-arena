/**
 * Cliente com a service role. SOMENTE para servidor (workers, scripts, server actions).
 * Ignora RLS: nunca importe isto em código que roda no navegador.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

export type ServiceClient = SupabaseClient<Database>;

export function createServiceClient(
  url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY,
): ServiceClient {
  if ("window" in globalThis) {
    throw new Error("createServiceClient não pode ser usado no navegador");
  }
  if (!url || !serviceRoleKey) {
    throw new Error(
      "Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no arquivo .env da raiz do projeto",
    );
  }
  return createClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
