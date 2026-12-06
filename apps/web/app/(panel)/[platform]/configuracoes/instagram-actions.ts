"use server";

import { createServiceClient } from "@follower-arena/database/server";
import { disconnect } from "@follower-arena/instagram";
import { revalidatePath } from "next/cache";
import { loadArena } from "@/lib/arena-context";
import type { QueueActionState } from "../../automation-actions";

/** Desconecta o Instagram (apaga o token guardado). Só admin. */
export async function disconnectInstagram(_prev: QueueActionState): Promise<QueueActionState> {
  const { arena } = await loadArena("instagram");
  await disconnect(createServiceClient(), arena.account.id);
  revalidatePath("/", "layout");
  return { ok: "Instagram desconectado." };
}
