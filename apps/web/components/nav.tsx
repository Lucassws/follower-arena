"use client";

import { InstagramIcon } from "./icons";
import {
  BarChart3,
  LayoutDashboard,
  ScrollText,
  Settings,
  Music2,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

const ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/instagram", label: "Instagram", icon: InstagramIcon },
  { href: "/tiktok", label: "TikTok", icon: Music2, soon: true },
  {
    href: "/instagram/configuracoes",
    label: "Configurações",
    icon: Settings,
    match: "/configuracoes",
  },
  { href: "/acessos", label: "Acessos ao ranking", icon: BarChart3 },
  { href: "/logs", label: "Logs", icon: ScrollText },
] as const;

function isActive(pathname: string, item: (typeof ITEMS)[number]) {
  if ("exact" in item && item.exact) return pathname === item.href;
  if ("match" in item) return pathname.includes(item.match);
  if (item.href === "/instagram")
    return (
      pathname.startsWith("/instagram") && !pathname.includes("/configuracoes")
    );
  return pathname.startsWith(item.href);
}

export function Nav({
  orientation,
}: {
  orientation: "vertical" | "horizontal";
}) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Principal"
      className={cn(
        orientation === "vertical"
          ? "flex flex-col gap-1"
          : "flex gap-1 overflow-x-auto pb-1",
      )}
    >
      {ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isActive(pathname, item);
        const soon = "soon" in item && item.soon;
        const className = cn(
          "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
          active
            ? "bg-gradient-to-r from-violet-500/20 to-blue-500/10 text-white ring-1 ring-inset ring-violet-400/20"
            : "text-ink-2 hover:bg-white/5 hover:text-ink",
          soon && "pointer-events-none opacity-50",
        );
        if (soon) {
          return (
            <span key={item.href} className={className} aria-disabled="true">
              <Icon className="size-4" aria-hidden />
              {item.label}
              <span className="ml-auto rounded-full bg-white/5 px-1.5 text-[10px] uppercase tracking-wide">
                em breve
              </span>
            </span>
          );
        }
        return (
          <Link
            key={item.href}
            href={item.href}
            className={className}
            aria-current={active ? "page" : undefined}
          >
            <Icon className="size-4" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
