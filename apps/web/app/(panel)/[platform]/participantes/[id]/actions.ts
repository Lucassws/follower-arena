"use server";

import { AVATARS_BUCKET } from "@follower-arena/database";
import { createServiceClient } from "@follower-arena/database/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";

const schema = z.object({
  platform: z.string(),
  followerId: z.uuid(),
  action: z.enum(["exclude", "restore"]),
  reason: z.string().trim().max(200).optional(),
});

export interface ParticipantActionState {
  error?: string;
  ok?: string;
}

/**
 * Excluir: remove o participante das partidas (ex.: pediu para sair — LGPD). Nunca volta sozinho.
 * Reativar: devolve como "ativo". A escrita passa pelo RLS (só admins, só as colunas status/motivo).
 */
export async function updateParticipantStatus(
  _prev: ParticipantActionState,
  formData: FormData,
): Promise<ParticipantActionState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Dados inválidos." };
  const { platform, followerId, action, reason } = parsed.data;

  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("followers")
    .update(
      action === "exclude"
        ? { status: "excluded", excluded_reason: reason || "Excluído pelo administrador" }
        : { status: "active", excluded_reason: null },
    )
    .eq("id", followerId)
    .select("id");

  if (error) return { error: error.message };
  if (!data.length) return { error: "Participante não encontrado ou sem permissão." };

  revalidatePath(`/${platform}`, "layout");
  return { ok: action === "exclude" ? "Participante excluído das partidas." : "Participante reativado." };
}

/**
 * Apaga os dados de um participante (pedido LGPD). O banco confere se é admin e anonimiza tudo;
 * as fotos do storage só a service role apaga, então isso roda aqui no servidor, depois da checagem.
 */
export async function eraseParticipant(_prev: ParticipantActionState, formData: FormData): Promise<ParticipantActionState> {
  const parsed = z.object({ platform: z.string(), followerId: z.uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Dados inválidos." };
  const { platform, followerId } = parsed.data;

  const { supabase } = await requireAdmin();
  const { data: paths, error } = await supabase.rpc("admin_erase_follower", { p_follower_id: followerId });
  if (error) return { error: error.message };

  if (paths?.length) {
    const { error: rmErr } = await createServiceClient().storage.from(AVATARS_BUCKET).remove(paths);
    if (rmErr) return { error: `Dados apagados, mas as fotos não: ${rmErr.message}` };
  }
  revalidatePath(`/${platform}`, "layout");
  return { ok: "Dados apagados." };
}
