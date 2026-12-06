import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Pagination } from "@/components/pagination";
import { Badge, Card, EmptyState } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { ENTRY_STATUS, formatDateTime, nf } from "@/lib/format";

const PAGE = 50;

export default async function EntriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ platform: string }>;
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { platform: p } = await params;
  const sp = await searchParams;
  const { supabase, arena, platform } = await loadArena(p);
  const page = Math.max(1, Number(sp.pagina) || 1);
  const tz = arena.settings.timezone;

  const { data, count, error } = await supabase
    .from("entry_requests")
    .select("*", { count: "exact" })
    .eq("social_account_id", arena.account.id)
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);
  if (error) throw new Error(error.message);

  return (
    <>
      <p className="mb-4 text-sm text-ink-2">
        Cada comentário com <span className="font-medium text-ink">“{arena.settings.entry_keyword}”</span> vira uma inscrição.
        O sistema manda o direct e, quando a pessoa responde, confirma foto, nome e se ela segue o perfil.{" "}
        <span className="tabular">({nf.format(count ?? 0)} no total)</span>
      </p>

      {data.length ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-medium">Pessoa</th>
                <th className="px-4 py-3 font-medium">Comentário</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Comentou em</th>
                <th className="px-4 py-3 font-medium">Direct</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((r) => {
                const meta = ENTRY_STATUS[r.status];
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar username={r.username} size={28} />
                        {r.follower_id ? (
                          <Link href={`/${platform.id}/participantes/${r.follower_id}`} className="font-medium hover:underline">
                            @{r.username}
                          </Link>
                        ) : (
                          <span className="font-medium">@{r.username}</span>
                        )}
                      </div>
                    </td>
                    <td className="max-w-48 truncate px-4 py-2.5 text-ink-2">{r.comment_id ? (r.comment_text ?? "—") : <span className="text-ink-3">pelo direct</span>}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      {r.last_error && <p className="mt-1 text-xs text-rose-300">{r.last_error}</p>}
                    </td>
                    <td className="px-4 py-2.5 text-ink-2 tabular">{formatDateTime(r.created_at, tz)}</td>
                    <td className="px-4 py-2.5 text-ink-2 tabular">{formatDateTime(r.dm_sent_at, tz)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      ) : (
        <EmptyState icon={MessageSquare} title="Nenhuma inscrição ainda">
          Conecte o Instagram em <Link href={`/${platform.id}/configuracoes`} className="text-violet-300 hover:underline">Configurações</Link>.
          Depois, cada comentário com a palavra-chave aparece aqui.
        </EmptyState>
      )}

      <Pagination basePath={`/${platform.id}/inscricoes`} params={{}} page={page} pageCount={Math.ceil((count ?? 0) / PAGE)} />
    </>
  );
}
