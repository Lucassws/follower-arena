import { InstagramIcon } from "@/components/icons";
import { ArenaTabs } from "@/components/arena-tabs";
import { Badge } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";

export default async function ArenaLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ platform: string }>;
}) {
  const { platform: platformParam } = await params;
  const { arena, platform } = await loadArena(platformParam);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-fuchsia-500/30 to-orange-400/20">
          <InstagramIcon className="size-5 text-fuchsia-200" aria-hidden />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Arena {platform.label}</h1>
          <p className="text-sm text-ink-2">@{arena.account.handle}</p>
        </div>
        <div className="ml-auto">
          <Badge tone={arena.settings.automation_enabled ? "good" : "neutral"}>
            {arena.settings.automation_enabled ? "Automação ligada" : "Automação desligada"}
          </Badge>
        </div>
      </div>
      <ArenaTabs platform={platform.id} />
      {children}
    </>
  );
}
