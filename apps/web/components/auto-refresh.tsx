"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Enquanto `active`, recarrega os dados da página a cada `seconds` (ex.: partida rodando). */
export function AutoRefresh({
  active,
  seconds = 5,
}: {
  active: boolean;
  seconds?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(id);
  }, [active, seconds, router]);
  return null;
}
