import { Swords } from "lucide-react";
import Link from "next/link";
import { Badge, Card, EmptyState } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { formatDate, formatDateTime, MATCH_STATUS, nf } from "@/lib/format";

export default async function MatchesPage({ params }: { params: Promise<{ platform: string }> }) {
  const { platform: p } = await params;
  const { supabase, arena, platform } = await loadArena(p);
  const tz = arena.settings.timezone;

  const { data: matches, error } = await supabase
    .from("matches")
    .select("*")
    .eq("social_account_id", arena.account.id)
    .order("match_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw new Error(error.message);

  const ids = matches.map((m) => m.id);
  const { data: results } = ids.length
    ? await supabase.from("match_results").select("match_id, position, username").in("match_id", ids)
    : { data: [] };
  const podium = new Map<string, string[]>();
  for (const r of results ?? []) {
    const list = podium.get(r.match_id) ?? [];
    list[r.position - 1] = r.username;
    podium.set(r.match_id, list);
  }

  if (!matches.length) {
    return (
      <EmptyState icon={Swords} title="Nenhuma partida ainda">
        As partidas diárias automáticas chegam na Fase 4. Por enquanto, rode <code>npm run match</code> no computador do
        projeto. Cada partida guarda a seed, então pode ser reproduzida exatamente igual.
      </EmptyState>
    );
  }

  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs text-ink-3">
          <tr className="border-b border-line">
            <th className="px-4 py-3 font-medium">Data</th>
            <th className="px-4 py-3 font-medium">Tipo</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 text-right font-medium">Participantes</th>
            <th className="px-4 py-3 font-medium">Pódio</th>
            <th className="px-4 py-3 font-medium">Seed</th>
            <th className="px-4 py-3 font-medium">Concluída</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {matches.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-2.5 tabular">
                <Link href={`/${platform.id}/partidas/${m.id}`} className="text-violet-300 hover:underline">
                  {formatDate(m.match_date)}
                </Link>
              </td>
              <td className="px-4 py-2.5 text-ink-2">
                {m.kind === "test" ? <Badge tone="warn">Teste</Badge> : m.kind === "daily" ? "Do dia" : "Extra"}
              </td>
              <td className="px-4 py-2.5">
                <Badge tone={MATCH_STATUS[m.status].tone}>{MATCH_STATUS[m.status].label}</Badge>
              </td>
              <td className="px-4 py-2.5 text-right tabular">{nf.format(m.participant_count)}</td>
              <td className="px-4 py-2.5">
                {(podium.get(m.id) ?? []).map((u, i) => (
                  <span key={i} className="mr-2 whitespace-nowrap">
                    {["🥇", "🥈", "🥉"][i]} @{u}
                  </span>
                ))}
              </td>
              <td className="px-4 py-2.5 font-mono text-xs text-ink-3">{m.seed}</td>
              <td className="px-4 py-2.5 text-ink-2 tabular">{formatDateTime(m.completed_at, tz)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
