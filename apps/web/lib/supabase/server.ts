import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@follower-arena/database";
import { cookies } from "next/headers";
import { publicEnv } from "../env";

/**
 * Cliente com a sessão do usuário logado (chave pública + cookie).
 * Todas as leituras do painel passam por aqui e são filtradas pelo RLS.
 */
export async function createClient() {
  // Ler os cookies primeiro torna a rota dinâmica (o painel depende da sessão; nunca é pré-renderizado).
  const cookieStore = await cookies();
  const { url, anonKey } = publicEnv();
  if (!url || !anonKey) throw new Error("Supabase não configurado: preencha o .env da raiz");

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Chamado de um Server Component: o proxy renova a sessão.
        }
      },
    },
  });
}
