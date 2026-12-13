"use client";

import { useState } from "react";

export interface ViewsPoint {
  day: string; // YYYY-MM-DD
  views: number;
  visits: number;
  visitors: number;
  searches: number;
}

const nf = new Intl.NumberFormat("pt-BR");
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/**
 * Visitantes únicos por dia (uma série só: o título nomeia, sem legenda).
 * Passe o mouse (ou o dedo/teclado) numa barra para ver visitantes, visualizações e buscas do dia.
 */
export function ViewsChart({ data }: { data: ViewsPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.visitors));
  const active = hover != null ? data[hover] : data.at(-1);
  const step = Math.ceil(data.length / 6);

  return (
    <div>
      <div className="mb-3 h-5 text-xs text-ink-2 tabular">
        {active && (
          <>
            <span className="text-ink">
              {hover == null ? "Hoje" : dayLabel(active.day)}
            </span>{" "}
            · <span className="text-ink">{nf.format(active.visitors)}</span>{" "}
            visitantes ·{" "}
            <span className="text-ink">{nf.format(active.views)}</span>{" "}
            visualizações ·{" "}
            <span className="text-ink">{nf.format(active.searches)}</span>{" "}
            buscas
          </>
        )}
      </div>

      <div className="flex gap-2">
        <div
          className="flex h-44 flex-col justify-between text-right text-[11px] text-ink-3 tabular"
          aria-hidden
        >
          <span>{nf.format(max)}</span>
          <span>0</span>
        </div>
        <div
          className="relative flex h-44 flex-1 items-end gap-[2px] border-b border-white/15"
          role="img"
          aria-label={`Visitantes por dia nos últimos ${data.length} dias`}
          onMouseLeave={() => setHover(null)}
        >
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/5"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/5"
            aria-hidden
          />
          {data.map((d, i) => (
            <div
              key={d.day}
              className="relative flex h-full flex-1 cursor-default items-end justify-center"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onTouchStart={() => setHover(i)}
              tabIndex={0}
              aria-label={`${dayLabel(d.day)}: ${d.visitors} visitantes, ${d.views} visualizações, ${d.searches} buscas`}
            >
              {hover === i && (
                <div
                  className="absolute inset-0 rounded bg-white/5"
                  aria-hidden
                />
              )}
              <div
                className="relative w-full max-w-5 rounded-t-[4px] bg-chart-in"
                style={{
                  height: d.visitors
                    ? `${Math.max(2, (d.visitors / max) * 100)}%`
                    : 0,
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div
        className="ml-8 mt-2 flex gap-[2px] text-[11px] text-ink-3 tabular"
        aria-hidden
      >
        {data.map((d, i) => (
          <span key={d.day} className="flex-1 text-center">
            {(data.length - 1 - i) % step === 0 ? dayLabel(d.day) : ""}
          </span>
        ))}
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
                <th className="px-3 py-1.5 text-right font-medium">
                  Visitantes
                </th>
                <th className="px-3 py-1.5 text-right font-medium">Visitas</th>
                <th className="px-3 py-1.5 text-right font-medium">
                  Visualizações
                </th>
                <th className="px-3 py-1.5 text-right font-medium">Buscas</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="px-3 py-1">{dayLabel(d.day)}</td>
                  <td className="px-3 py-1 text-right text-ink">
                    {nf.format(d.visitors)}
                  </td>
                  <td className="px-3 py-1 text-right text-ink">
                    {nf.format(d.visits)}
                  </td>
                  <td className="px-3 py-1 text-right text-ink">
                    {nf.format(d.views)}
                  </td>
                  <td className="px-3 py-1 text-right text-ink">
                    {nf.format(d.searches)}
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
