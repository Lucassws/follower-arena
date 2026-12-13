import { Eye } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getArena } from "@/lib/data/arena";
import { AccessView, PERIODS } from "./access-view";

export const metadata = { title: "Acessos ao ranking" };

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const { supabase } = await requireAdmin();
  const { dias } = await searchParams;
  const days = PERIODS.find((p) => String(p) === dias) ?? 30;
  const arena = await getArena(supabase, "instagram");
  const tz = arena?.settings.timezone ?? "America/Sao_Paulo";

  const [dailyRes, breakdownRes] = await Promise.all([
    supabase.rpc("ranking_view_daily", { p_days: days, p_timezone: tz }),
    supabase.rpc("ranking_view_breakdown", { p_days: days, p_timezone: tz }),
  ]);
  if (dailyRes.error || breakdownRes.error) {
    return (
      <>
        <PageHeader title="Acessos ao ranking" />
        <EmptyState icon={Eye} title="Métricas ainda não disponíveis">
          Rode a migration <code>20261213000013_ranking_views.sql</code> no SQL Editor do Supabase.
        </EmptyState>
      </>
    );
  }

  const daily = dailyRes.data.map((d) => ({
    day: d.day,
    views: Number(d.views),
    visits: Number(d.visits),
    visitors: Number(d.visitors),
    searches: Number(d.searches),
  }));
  return <AccessView days={days} daily={daily} breakdown={breakdownRes.data} />;
}
