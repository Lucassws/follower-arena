import { Eye, ExternalLink, Search, Users, UserRound } from "lucide-react";
import Link from "next/link";
import { Card, CardTitle, PageHeader, StatCard, buttonClass, cn } from "@/components/ui";
import { ViewsChart, type ViewsPoint } from "@/components/views-chart";
import { formatDate, nf } from "@/lib/format";

export const PERIODS = [7, 30, 90] as const;
const SOURCE: Record<string, string> = {
  instagram: "Instagram",
  direto: "Direto (link salvo ou digitado)",
  facebook: "Facebook",
  google: "Google",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  x: "X (Twitter)",
};
const PAGE: Record<string, string> = { ranking: "Ranking (última partida)", day: "Partida de um dia", history: "Histórico" };
const DEVICE: Record<string, string> = { mobile: "Celular", desktop: "Computador" };

function Bars({ rows, label, empty }: { rows: { key: string; views: number }[]; label: (k: string) => string; empty: string }) {
  const total = rows.reduce((s, r) => s + r.views, 0);
  if (!total) return <p className="text-sm text-ink-3">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const pct = Math.round((r.views / total) * 100);
        return (
          <li key={r.key}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="truncate">{label(r.key)}</span>
              <span className="shrink-0 tabular text-ink-2">
                {nf.format(r.views)} <span className="text-ink-3">· {pct}%</span>
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-white/5">
              <div className="h-full rounded-full bg-chart-in" style={{ width: `${Math.max(2, pct)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** A página de métricas (só o desenho; os dados vêm de page.tsx). */
export function AccessView({
  days,
  daily,
  breakdown,
}: {
  days: number;
  daily: ViewsPoint[];
  breakdown: { dimension: string; key: string; views: number }[];
}) {
  const sum = (k: "views" | "visits" | "visitors" | "searches") => daily.reduce((s, d) => s + d[k], 0);
  const today = daily.at(-1);
  const by = (dim: string) => breakdown.filter((r) => r.dimension === dim).map((r) => ({ key: r.key, views: Number(r.views) }));

  return (
    <>
      <PageHeader
        title="Acessos ao ranking"
        subtitle="Quem visitou a página pública do ranking (sem login)"
        actions={
          <>
            <div className="flex rounded-xl border border-line bg-white/5 p-0.5 text-sm">
              {PERIODS.map((p) => (
                <Link
                  key={p}
                  href={`/acessos?dias=${p}`}
                  aria-current={p === days ? "page" : undefined}
                  className={cn("rounded-lg px-3 py-1.5", p === days ? "bg-white/10 text-ink" : "text-ink-2 hover:text-ink")}
                >
                  {p} dias
                </Link>
              ))}
            </div>
            <a href="/ranking" target="_blank" rel="noreferrer" className={buttonClass()}>
              Abrir o ranking <ExternalLink className="size-4" aria-hidden />
            </a>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Visitantes hoje" value={nf.format(today?.visitors ?? 0)} hint={`${nf.format(today?.views ?? 0)} visualizações`} icon={UserRound} />
        <StatCard label={`Visitantes em ${days} dias`} value={nf.format(sum("visitors"))} hint={`${nf.format(sum("visits"))} visitas`} icon={Users} tone="blue" />
        <StatCard label="Visualizações" value={nf.format(sum("views"))} hint="páginas abertas no período" icon={Eye} tone="good" />
        <StatCard label="Buscas pelo @" value={nf.format(sum("searches"))} hint="gente procurando a própria posição" icon={Search} tone="warn" />
      </div>

      <Card className="mt-4">
        <CardTitle>Visitantes por dia</CardTitle>
        <ViewsChart data={daily} />
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>De onde vieram</CardTitle>
          <Bars rows={by("source")} label={(k) => SOURCE[k] ?? k} empty="Nenhuma visita no período." />
        </Card>
        <Card>
          <CardTitle>Páginas mais vistas</CardTitle>
          <Bars rows={by("page")} label={(k) => PAGE[k] ?? k} empty="Nenhuma visualização no período." />
        </Card>
        <Card>
          <CardTitle>Celular ou computador</CardTitle>
          <Bars rows={by("device")} label={(k) => DEVICE[k] ?? k} empty="Nenhum visitante no período." />
        </Card>
        <Card>
          <CardTitle>Partidas antigas mais abertas</CardTitle>
          <Bars
            rows={by("match").slice(0, 6)}
            label={(k) => `Partida de ${formatDate(k.slice(-10))}`}
            empty="Ninguém abriu uma partida antiga no período."
          />
        </Card>
      </div>

      <p className="mt-4 text-xs text-ink-3">
        Visitantes são contados por dia, sem cookie e sem guardar IP: a mesma pessoa em dois dias diferentes conta duas
        vezes. Uma <strong className="text-ink-2">visita</strong> é cada vez que alguém chega de fora (por exemplo, pelo
        link da bio). Robôs e prévias de link (WhatsApp, Instagram) não contam.
      </p>
    </>
  );
}
