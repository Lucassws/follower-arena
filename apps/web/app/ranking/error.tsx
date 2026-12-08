"use client";

import { Swords } from "lucide-react";
import { EmptyState, buttonClass } from "@/components/ui";

/** Se o banco falhar (ou a migration 12 ainda não foi rodada), mostra um aviso em vez da tela de erro. */
export default function RankingError({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState icon={Swords} title="O ranking está indisponível agora">
      <p>Tente de novo em alguns minutos.</p>
      <button type="button" onClick={reset} className={`${buttonClass()} mt-4`}>
        Tentar de novo
      </button>
    </EmptyState>
  );
}
