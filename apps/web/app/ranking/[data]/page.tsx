import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDate } from "@/lib/data/public-ranking";
import { formatDate } from "@/lib/format";
import { RankingView, readRankingParams } from "../ranking-view";

type Params = Promise<{ data: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { data } = await params;
  return isDate(data) ? { title: `Partida de ${formatDate(data)}` } : {};
}

export default async function DayRankingPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ pagina?: string; busca?: string }>;
}) {
  const { data } = await params;
  if (!isDate(data)) notFound();
  const { page, search } = await readRankingParams(searchParams);
  return <RankingView date={data} search={search} page={page} />;
}
