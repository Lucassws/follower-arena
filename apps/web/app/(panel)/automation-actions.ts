"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";

export interface QueueActionState {
  ok?: string;
  error?: string;
}

/**
 * Botões do Dashboard:
 *   - "test": partida de teste (substitui o teste anterior, não vale como partida do dia)
 *   - "daily": partida oficial de hoje; `replace` = rodar de novo e apagar ganhadores e vídeo anteriores
 */
export async function requestMatch(
  accountId: string,
  mode: "test" | "daily",
  replace: boolean,
  _prev: QueueActionState,
): Promise<QueueActionState> {
  if (!z.uuid().safeParse(accountId).success || (mode !== "test" && mode !== "daily")) return { error: "Pedido inválido." };
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("request_match", { p_social_account_id: accountId, p_mode: mode, p_replace: replace });
  if (error) {
    if (/já foi rodada/.test(error.message)) return { error: "A partida de hoje já foi rodada. Atualize a página e confirme para rodar de novo." };
    return { error: error.message };
  }
  revalidatePath("/", "layout");
  return {
    ok:
      mode === "test"
        ? "Partida de teste na fila. O vídeo fica pronto em alguns minutos (o teste anterior será substituído)."
        : "Partida do dia na fila. O vídeo fica pronto em alguns minutos.",
  };
}

/** Pede para gerar de novo o vídeo de uma partida já calculada. */
export async function retryVideo(matchId: string, _prev: QueueActionState): Promise<QueueActionState> {
  if (!z.uuid().safeParse(matchId).success) return { error: "Partida inválida." };
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("request_video_retry", { p_match_id: matchId });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Vídeo na fila para ser gerado de novo." };
}
