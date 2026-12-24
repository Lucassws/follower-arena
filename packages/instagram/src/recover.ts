/**
 * Recupera comentários que o sistema não entendeu na época ("arenaaaa", "eu") e que hoje entenderia.
 * A Meta só aceita resposta privada até 7 dias depois do comentário; aqui vai com folga.
 */
import type { ServiceClient } from "@follower-arena/database/server";
import { processEvents, type ProcessSummary } from "./runner";
import { wantsToEnter } from "./keyword";

const WINDOW_MS = 6.5 * 24 * 60 * 60 * 1000;
const PAGE = 1000;

export interface MissedComment {
  id: string;
  accountId: string;
  senderId: string;
  username: string;
  text: string;
}

/** Um por pessoa (o mais recente), só de quem nunca teve inscrição nem é participante. */
export async function findMissedComments(db: ServiceClient, now = Date.now()): Promise<MissedComment[]> {
  const { data: settings, error } = await db.from("application_settings").select("social_account_id, entry_keyword");
  if (error) throw new Error(`Configurações: ${error.message}`);
  const keywordOf = new Map((settings ?? []).map((s) => [s.social_account_id, s.entry_keyword]));

  const found = new Map<string, MissedComment>();
  for (let from = 0; ; from += PAGE) {
    const { data, error: evErr } = await db
      .from("instagram_events")
      .select("id, social_account_id, sender_id, payload")
      .eq("kind", "comment")
      .eq("status", "ignored")
      .gte("received_at", new Date(now - WINDOW_MS).toISOString())
      .order("received_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    if (evErr) throw new Error(`Ler comentários: ${evErr.message}`);
    for (const ev of data ?? []) {
      const keyword = keywordOf.get(ev.social_account_id);
      const { text = "", username = ev.sender_id } = (ev.payload ?? {}) as { text?: string; username?: string };
      const person = `${ev.social_account_id}:${ev.sender_id}`;
      if (!keyword || found.has(person) || !wantsToEnter(text, keyword)) continue;
      found.set(person, { id: ev.id, accountId: ev.social_account_id, senderId: ev.sender_id, username, text });
    }
    if ((data ?? []).length < PAGE) break;
  }

  const all = [...found.values()];
  for (let i = 0; i < all.length; i += 100) {
    const senders = all.slice(i, i + 100).map((c) => c.senderId);
    for (const table of ["entry_requests", "followers"] as const) {
      const { data, error: e } = await db.from(table).select("social_account_id, platform_user_id").in("platform_user_id", senders);
      if (e) throw new Error(`Conferir participantes: ${e.message}`);
      for (const r of data ?? []) found.delete(`${r.social_account_id}:${r.platform_user_id}`);
    }
  }
  return [...found.values()].reverse();
}

/** Devolve os comentários para a fila e manda o direct de inscrição, em lotes pequenos. */
export async function recoverComments(db: ServiceClient, comments: MissedComment[]): Promise<ProcessSummary> {
  const total: ProcessSummary = { processed: 0, failed: 0, authErrors: 0 };
  for (let i = 0; i < comments.length && !total.authErrors; i += 10) {
    const ids = comments.slice(i, i + 10).map((c) => c.id);
    const { error } = await db
      .from("instagram_events")
      .update({ status: "pending", attempts: 0, next_attempt_at: new Date().toISOString() })
      .in("id", ids)
      .eq("status", "ignored");
    if (error) throw new Error(`Reabrir comentários: ${error.message}`);
    const r = await processEvents(db, { ids, limit: ids.length });
    total.processed += r.processed;
    total.failed += r.failed;
    total.authErrors += r.authErrors;
  }
  return total;
}
