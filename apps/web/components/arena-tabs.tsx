"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

const TABS = [
  { slug: "", label: "Visão geral" },
  { slug: "participantes", label: "Participantes" },
  { slug: "inscricoes", label: "Inscrições" },
  { slug: "historico", label: "Entradas e saídas" },
  { slug: "partidas", label: "Partidas" },
  { slug: "videos", label: "Vídeos" },
  { slug: "configuracoes", label: "Configurações" },
];

export function ArenaTabs({ platform }: { platform: string }) {
  const pathname = usePathname();
  const base = `/${platform}`;
  return (
    <div className="-mx-4 mb-6 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
      <nav aria-label="Seções da arena" className="flex min-w-max gap-1">
        {TABS.map((tab) => {
          const href = tab.slug ? `${base}/${tab.slug}` : base;
          const active = tab.slug
            ? pathname.startsWith(href)
            : pathname === base;
          return (
            <Link
              key={tab.slug}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-3 py-2.5 text-sm transition",
                active
                  ? "border-violet-400 text-white"
                  : "border-transparent text-ink-2 hover:text-ink",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
