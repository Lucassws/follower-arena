import type { FollowerStatus } from "@follower-arena/database";
import { Search, Users } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Pagination } from "@/components/pagination";
import { Badge, buttonClass, cn, EmptyState, inputClass } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { listParticipants } from "@/lib/data/arena";
import { FOLLOWER_STATUS, nf } from "@/lib/format";

const FILTERS: Array<{ value: FollowerStatus | "all"; label: string }> = [
  { value: "active", label: "Ativos" },
  { value: "pending", label: "Pendentes" },
  { value: "inactive", label: "Inativos" },
  { value: "excluded", label: "Excluídos" },
  { value: "all", label: "Todos" },
];

export default async function ParticipantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ platform: string }>;
  searchParams: Promise<{ q?: string; status?: string; pagina?: string }>;
}) {
  const { platform: p } = await params;
  const sp = await searchParams;
  const { supabase, arena, platform } = await loadArena(p);

  const status = (FILTERS.find((f) => f.value === sp.status)?.value ?? "active") as FollowerStatus | "all";
  const { rows, total, page, pageCount } = await listParticipants(supabase, arena, {
    q: sp.q,
    status,
    page: Number(sp.pagina) || 1,
  });
  const basePath = `/${platform.id}/participantes`;

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const sp2 = new URLSearchParams();
            if (f.value !== "active") sp2.set("status", f.value);
            if (sp.q) sp2.set("q", sp.q);
            const qs = sp2.toString();
            return (
              <Link
                key={f.value}
                href={qs ? `${basePath}?${qs}` : basePath}
                className={cn(
                  "rounded-full px-3 py-1 text-sm transition",
                  status === f.value ? "bg-violet-500/20 text-white ring-1 ring-violet-400/30" : "text-ink-2 hover:bg-white/5",
                )}
              >
                {f.label}
              </Link>
            );
          })}
        </div>
        <form className="flex gap-2 md:w-80" role="search">
          {status !== "active" && <input type="hidden" name="status" value={status} />}
          <label className="sr-only" htmlFor="q">
            Pesquisar username
          </label>
          <input id="q" name="q" defaultValue={sp.q} placeholder="Pesquisar @username ou nome" className={inputClass} />
          <button type="submit" className={buttonClass()} aria-label="Pesquisar">
            <Search className="size-4" aria-hidden />
          </button>
        </form>
      </div>

      <p className="mb-3 text-sm text-ink-2">
        {nf.format(total)} {total === 1 ? "participante" : "participantes"}
        {sp.q && (
          <>
            {" "}para “{sp.q}” ·{" "}
            <Link href={status === "active" ? basePath : `${basePath}?status=${status}`} className="text-violet-300 hover:underline">
              limpar busca
            </Link>
          </>
        )}
      </p>

      {rows.length ? (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {rows.map((f) => (
            <li key={f.id}>
              <Link
                href={`${basePath}/${f.id}`}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface/80 p-3 transition hover:border-violet-400/30 hover:bg-surface-2"
              >
                <Avatar username={f.username} avatarPath={f.avatar_path} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">@{f.username}</p>
                  <p className="truncate text-xs text-ink-3">{f.display_name ?? "—"}</p>
                </div>
                {status === "all" && <Badge tone={FOLLOWER_STATUS[f.status].tone}>{FOLLOWER_STATUS[f.status].label}</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Users} title="Nenhum participante encontrado">
          {sp.q ? "Tente outro termo de busca." : "Rode npm run db:seed para gerar participantes fictícios."}
        </EmptyState>
      )}

      <Pagination basePath={basePath} params={{ q: sp.q, status: status === "active" ? undefined : status }} page={page} pageCount={pageCount} />
    </>
  );
}
