/**
 * Recebe eventos do webhook (grava na caixa de entrada) e processa a caixa de entrada.
 * Usado pela rota do webhook (na hora) e pelo worker (atrasados e novas tentativas).
 */
import type { InstagramEventRow, Json } from "@follower-arena/database";
import type { ServiceClient } from "@follower-arena/database/server";
import { handleEvent, type StoredEvent } from "./flow";
import { InstagramApiError, instagramApi } from "./graph";
import { supabaseStore } from "./store";
import type { InstagramEvent } from "./webhook";

/** Grava os eventos (ignora repetidos). Devolve os IDs novos, para processar em seguida. */
export async function ingestEvents(db: ServiceClient, events: InstagramEvent[]): Promise<string[]> {
  if (!events.length) return [];
  const igIds = [...new Set(events.map((e) => e.accountId))];
  const { data: creds, error } = await db
    .from("instagram_credentials")
    .select("social_account_id, ig_user_id")
    .in("ig_user_id", igIds);
  if (error) throw new Error(`Conta do Instagram: ${error.message}`);
  const accountOf = new Map((creds ?? []).map((c) => [c.ig_user_id, c.social_account_id]));

  // Evento de um perfil que não bate com a conta conectada: deixa rastro em Logs (senão some sem explicação)
  const unknown = igIds.filter((id) => !accountOf.has(id));
  if (unknown.length) {
    const msg = `Chegou evento do Instagram para um perfil que não está conectado (ID ${unknown.join(", ")}). Clique em Reconectar em Configurações.`;
    console.warn(`[instagram] ${msg}`);
    await db.from("automation_logs").insert({ source: "instagram", level: "warn", message: msg, context: { ids: unknown } });
  }

  const rows = events.flatMap((e) => {
    const social_account_id = accountOf.get(e.accountId);
    if (!social_account_id) return [];
    const payload =
      e.kind === "comment"
        ? { commentId: e.commentId, mediaId: e.mediaId, username: e.username, text: e.text }
        : { mid: e.mid, text: e.text };
    return [{ social_account_id, event_key: e.key, kind: e.kind, sender_id: e.senderId, payload: payload as Json }];
  });
  if (!rows.length) return [];

  const { data, error: insErr } = await db
    .from("instagram_events")
    .upsert(rows, { onConflict: "event_key", ignoreDuplicates: true })
    .select("id");
  if (insErr) throw new Error(`Gravar eventos: ${insErr.message}`);
  return (data ?? []).map((r) => r.id);
}

export interface ProcessSummary {
  processed: number;
  failed: number;
  /** Erros de token (precisa reconectar o Instagram no painel). */
  authErrors: number;
}

/** Processa eventos pendentes, em ordem de chegada (um por vez: a ordem importa). */
export async function processEvents(
  db: ServiceClient,
  opts: { ids?: string[]; limit?: number } = {},
): Promise<ProcessSummary> {
  const summary: ProcessSummary = { processed: 0, failed: 0, authErrors: 0 };
  const { data: events, error } = await db.rpc("ig_claim_events", { p_ids: opts.ids, p_limit: opts.limit ?? 20 });
  if (error) throw new Error(`Ler eventos: ${error.message}`);
  if (!events?.length) return summary;

  const store = supabaseStore(db);
  const creds = new Map<string, { token: string; igUserId: string } | null>();
  const credsFor = async (accountId: string) => {
    if (!creds.has(accountId)) {
      const { data } = await db
        .from("instagram_credentials")
        .select("access_token, ig_user_id")
        .eq("social_account_id", accountId)
        .maybeSingle();
      creds.set(accountId, data ? { token: data.access_token, igUserId: data.ig_user_id } : null);
    }
    return creds.get(accountId) ?? null;
  };

  for (const ev of events as InstagramEventRow[]) {
    let ok = false;
    let ignored = false;
    let failure: string | undefined;
    try {
      const c = await credsFor(ev.social_account_id);
      if (!c) throw new Error("Instagram não conectado (conecte em Configurações)");
      const outcome = await handleEvent(ev as unknown as StoredEvent, store, instagramApi(c.token, c.igUserId));
      ok = true;
      ignored = outcome === "ignored";
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
      if (err instanceof InstagramApiError && err.isAuthError) {
        summary.authErrors++;
        await db
          .from("social_accounts")
          .update({ connection_status: "expired" })
          .eq("id", ev.social_account_id);
      }
    }
    const { data: status } = await db.rpc("ig_finish_event", {
      p_id: ev.id,
      p_ok: ok,
      p_error: failure,
      p_ignored: ignored,
    });
    if (ok) summary.processed++;
    else {
      summary.failed++;
      if (status === "failed") {
        await store.log("error", `Evento do Instagram falhou de vez: ${failure}`, ev.social_account_id, {
          event_id: ev.id,
          kind: ev.kind,
        });
      }
    }
  }
  return summary;
}
