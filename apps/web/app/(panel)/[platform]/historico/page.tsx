import type { FollowerEventType } from "@follower-arena/database";
import { History } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Pagination } from "@/components/pagination";
import { Badge, Card, cn, EmptyState } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { EVENT_TYPE, formatDateTime, nf } from "@/lib/format";

const PAGE = 50;
const FILTERS: Array<{ value: string; label: string; types: FollowerEventType[] }> = [
  { value: "", label: "Tudo", types: ["joined", "confirmed", "rejoined", "left", "excluded", "profile_updated"] },
  { value: "entradas", label: "Entradas", types: ["joined", "confirmed", "rejoined"] },
  { value: "saidas", label: "Saídas", types: ["left", "excluded"] },
  { value: "perfil", label: "Mudanças de perfil", types: ["profile_updated"] },
];

export default async function HistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ platform: string }>;
  searchParams: Promise<{ tipo?: string; pagina?: string }>;
}) {
  const { platform: p } = await params;
  const sp = await searchParams;
  const { supabase, arena, platform } = await loadArena(p);
  const filter = FILTERS.find((f) => f.value === (sp.tipo ?? "")) ?? FILTERS[0]!;
  const page = Math.max(1, Number(sp.pagina) || 1);
  const basePath = `/${platform.id}/historico`;

  const { data: events, count, error } = await supabase
    .from("follower_events")
    .select("id, follower_id, event_type, details, occurred_at", { count: "exact" })
    .eq("social_account_id", arena.account.id)
    .in("event_type", filter.types)
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  if (error) throw new Error(error.message);

  const ids = [...new Set(events.map((e) => e.follower_id))];
  const { data: people } = ids.length
    ? await supabase.from("followers").select("id, username, avatar_path").in("id", ids)
    : { data: [] };
  const byId = new Map((people ?? []).map((f) => [f.id, f]));

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={f.value ? `${basePath}?tipo=${f.value}` : basePath}
            className={cn(
              "rounded-full px-3 py-1 text-sm transition",
              filter.value === f.value ? "bg-violet-500/20 text-white ring-1 ring-violet-400/30" : "text-ink-2 hover:bg-white/5",
            )}
          >
            {f.label}
          </Link>
        ))}
        <span className="ml-auto self-center text-sm text-ink-2 tabular">{nf.format(count ?? 0)} eventos</span>
      </div>

      {events.length ? (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {events.map((e) => {
              const f = byId.get(e.follower_id);
              const meta = EVENT_TYPE[e.event_type];
              const d = e.details as Record<string, string | null>;
              return (
                <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar username={f?.username ?? "?"} avatarPath={f?.avatar_path} size={34} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/${platform.id}/participantes/${e.follower_id}`} className="truncate text-sm font-medium hover:underline">
                      @{f?.username}
                    </Link>
                    {e.event_type === "profile_updated" && (
                      <p className="truncate text-xs text-ink-3">antes: @{d.old_username}</p>
                    )}
                  </div>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                  <time className="hidden w-32 text-right text-xs text-ink-3 tabular sm:block" dateTime={e.occurred_at}>
                    {formatDateTime(e.occurred_at, arena.settings.timezone)}
                  </time>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : (
        <EmptyState icon={History} title="Nenhum evento" />
      )}

      <Pagination basePath={basePath} params={{ tipo: filter.value || undefined }} page={page} pageCount={Math.ceil((count ?? 0) / PAGE)} />
    </>
  );
}
