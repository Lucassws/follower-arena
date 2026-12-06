import { loadArena } from "@/lib/arena-context";
import { formatDateTime } from "@/lib/format";
import { InstagramCard } from "./instagram-card";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ platform: string }>;
  searchParams: Promise<{ ig?: string; motivo?: string }>;
}) {
  const { platform: p } = await params;
  const { ig, motivo } = await searchParams;
  const { supabase, arena, platform } = await loadArena(p);

  const { count } = await supabase
    .from("followers")
    .select("*", { count: "exact", head: true })
    .eq("social_account_id", arena.account.id)
    .eq("status", "active");

  return (
    <div className="max-w-4xl space-y-4">
      {platform.id === "instagram" && (
        <InstagramCard
          supabase={supabase}
          account={arena.account}
          timezone={arena.settings.timezone}
          feedback={ig}
          reason={motivo}
        />
      )}
      <p className="text-xs text-ink-3">
        Última alteração: {formatDateTime(arena.settings.updated_at, arena.settings.timezone)}
      </p>
      <SettingsForm platform={platform.id} settings={arena.settings} activeCount={count ?? 0} />
    </div>
  );
}
