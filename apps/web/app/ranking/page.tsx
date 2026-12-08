import { RankingView, readRankingParams } from "./ranking-view";

export default async function RankingPage({ searchParams }: { searchParams: Promise<{ pagina?: string; busca?: string }> }) {
  const { page, search } = await readRankingParams(searchParams);
  return <RankingView date={null} search={search} page={page} />;
}
