"use client";

import { useState } from "react";

export interface ActivityPoint {
  day: string; // YYYY-MM-DD
  joined: number;
  left_count: number;
}

const nf = new Intl.NumberFormat("pt-BR");
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/**
 * Entradas (para cima) e saídas (para baixo) por dia, a partir de uma linha de base comum.
 * Cores validadas para o fundo escuro do painel; o tooltip e a tabela garantem leitura sem depender da cor.
 */
export function ActivityChart({ data }: { data: ActivityPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  // Escala robusta: um pico isolado (ex.: primeira importação) não achata todos os outros dias.
  // A barra cortada ganha um rótulo com o valor real.
  const values = data
    .flatMap((d) => [d.joined, d.left_count])
    .sort((a, b) => b - a);
  const [first = 1, second = 1] = values;
  const max = Math.max(
    1,
    first > second * 3 && second > 0 ? second * 1.25 : first,
  );
  const pct = (v: number, area: number) =>
    Math.min(100, (v / max) * 100 * area);
  const active = hover != null ? data[hover] : null;
  const totalIn = data.reduce((s, d) => s + d.joined, 0);
  const totalOut = data.reduce((s, d) => s + d.left_count, 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-chart-in" aria-hidden />{" "}
          Entradas{" "}
          <span className="tabular text-ink">{nf.format(totalIn)}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-chart-out" aria-hidden />{" "}
          Saídas <span className="tabular text-ink">{nf.format(totalOut)}</span>
        </span>
        <span className="ml-auto h-4 text-ink">
          {active && (
            <span className="tabular">
              {dayLabel(active.day)} ·{" "}
              <span className="text-ink-2">entradas</span>{" "}
              {nf.format(active.joined)} ·{" "}
              <span className="text-ink-2">saídas</span>{" "}
              {nf.format(active.left_count)}
            </span>
          )}
        </span>
      </div>

      <div
        className="relative flex h-44 items-stretch gap-[2px]"
        role="img"
        aria-label={`Entradas e saídas nos últimos ${data.length} dias: ${totalIn} entradas e ${totalOut} saídas`}
        onMouseLeave={() => setHover(null)}
      >
        {/* linha de base */}
        <div
          className="pointer-events-none absolute inset-x-0 top-[62%] h-px bg-white/15"
          aria-hidden
        />
        {data.map((d, i) => (
          <div
            key={d.day}
            className="relative flex flex-1 cursor-default flex-col"
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            tabIndex={0}
            aria-label={`${dayLabel(d.day)}: ${d.joined} entradas, ${d.left_count} saídas`}
          >
            {hover === i && (
              <div
                className="absolute inset-0 rounded bg-white/5"
                aria-hidden
              />
            )}
            <div className="relative flex h-[62%] items-end justify-center">
              {d.joined > max && (
                <span className="absolute -top-0.5 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-surface-2 px-1 text-[10px] text-ink tabular">
                  {nf.format(d.joined)}
                </span>
              )}
              <div
                className="w-full max-w-4 rounded-t-[4px] bg-chart-in"
                style={{
                  height: d.joined ? `${Math.max(2, pct(d.joined, 1))}%` : 0,
                }}
              />
            </div>
            <div className="relative flex h-[38%] items-start justify-center">
              <div
                className="w-full max-w-4 rounded-b-[4px] bg-chart-out"
                style={{
                  height: d.left_count
                    ? `${Math.max(3, pct(d.left_count, 62 / 38))}%`
                    : 0,
                }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 flex justify-between text-[11px] text-ink-3 tabular">
        <span>{data[0] && dayLabel(data[0].day)}</span>
        <span>{data.at(-1) && dayLabel(data.at(-1)!.day)}</span>
      </div>

      <details className="mt-3 text-xs text-ink-2">
        <summary className="cursor-pointer select-none hover:text-ink">
          Ver como tabela
        </summary>
        <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-line">
          <table className="w-full tabular">
            <thead className="sticky top-0 bg-surface-2 text-left text-ink-3">
              <tr>
                <th className="px-3 py-1.5 font-medium">Dia</th>
                <th className="px-3 py-1.5 text-right font-medium">Entradas</th>
                <th className="px-3 py-1.5 text-right font-medium">Saídas</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="px-3 py-1">{dayLabel(d.day)}</td>
                  <td className="px-3 py-1 text-right text-ink">
                    {nf.format(d.joined)}
                  </td>
                  <td className="px-3 py-1 text-right text-ink">
                    {nf.format(d.left_count)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
