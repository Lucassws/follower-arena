"use server";

import { arenaSettingsSchema } from "@follower-arena/shared";
import { revalidatePath } from "next/cache";
import { loadArena } from "@/lib/arena-context";

export interface SettingsState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

export async function saveSettings(platform: string, _prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const { supabase, user, arena } = await loadArena(platform);

  const raw = Object.fromEntries(formData);
  const parsed = arenaSettingsSchema.safeParse({
    ...raw,
    automation_enabled: formData.get("automation_enabled") === "on",
    auto_publish: formData.get("auto_publish") === "on",
    sound_enabled: formData.get("sound_enabled") === "on",
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??= issue.message;
    }
    return { error: "Corrija os campos destacados.", fieldErrors };
  }

  const { data, error } = await supabase
    .from("application_settings")
    .update({ ...parsed.data, updated_by: user.id })
    .eq("social_account_id", arena.account.id)
    .select("social_account_id");

  if (error) return { error: error.message };
  if (!data.length) return { error: "Sem permissão para alterar as configurações." };

  revalidatePath("/", "layout");
  return { ok: true };
}
