"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";

export interface QueueActionState {
  ok?: string;
  error?: string;
}

/** Coloca uma partida manual na fila (o worker roda em seguida, se estiver ligado). */
export async function runMatchNow(accountId: string, _prev: QueueActionState): Promise<QueueActionState> {
  if (!z.uuid().safeParse(accountId).success) return { error: "Arena inválida." };
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("request_match_now", { p_social_account_id: accountId });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Partida na fila. O vídeo fica pronto em alguns minutos." };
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
