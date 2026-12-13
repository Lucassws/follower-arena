"use client";

import { useEffect } from "react";

/**
 * Avisa o servidor que a página foi vista (uma vez por página/busca).
 * A origem (Instagram, Google...) só vale para a primeira página da visita nesta aba.
 */
export function TrackView({ path, searched, page }: { path: string; searched: boolean; page: number }) {
  useEffect(() => {
    let entry = false;
    try {
      entry = !sessionStorage.getItem("arena-visit");
      sessionStorage.setItem("arena-visit", "1");
    } catch {
      // navegação privada sem sessionStorage: conta como entrada
      entry = true;
    }
    const body = JSON.stringify({ path, searched, entry, referrer: entry ? document.referrer : "" });
    const sent = navigator.sendBeacon?.("/api/ranking/view", new Blob([body], { type: "application/json" }));
    if (!sent) void fetch("/api/ranking/view", { method: "POST", body, keepalive: true }).catch(() => {});
  }, [path, searched, page]);
  return null;
}
