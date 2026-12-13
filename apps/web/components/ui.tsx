type IconType = React.ComponentType<{
  className?: string;
  "aria-hidden"?: boolean;
}>;
import Link from "next/link";
import type { Tone } from "@/lib/format";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-line bg-surface/90 p-5 shadow-lg shadow-black/20",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold text-ink">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

const TONES: Record<Tone, string> = {
  neutral: "bg-white/5 text-ink-2 ring-white/10",
  good: "bg-emerald-500/10 text-emerald-300 ring-emerald-400/20",
  warn: "bg-amber-500/10 text-amber-300 ring-amber-400/20",
  bad: "bg-rose-500/10 text-rose-300 ring-rose-400/20",
  info: "bg-blue-500/10 text-blue-300 ring-blue-400/20",
  accent: "bg-violet-500/10 text-violet-300 ring-violet-400/20",
};

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: Tone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "accent",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: IconType;
  tone?: "accent" | "blue" | "good" | "bad" | "warn";
}) {
  const iconTone = {
    accent: "from-violet-500/25 to-violet-500/5 text-violet-300",
    blue: "from-blue-500/25 to-blue-500/5 text-blue-300",
    good: "from-emerald-500/25 to-emerald-500/5 text-emerald-300",
    bad: "from-rose-500/25 to-rose-500/5 text-rose-300",
    warn: "from-amber-500/25 to-amber-500/5 text-amber-300",
  }[tone];
  return (
    <Card className="flex items-start gap-4">
      {Icon && (
        <div
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br",
            iconTone,
          )}
        >
          <Icon className="size-5" aria-hidden />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-3">
          {label}
        </p>
        <p className="mt-1 truncate text-2xl font-semibold">{value}</p>
        {hint && <p className="mt-0.5 truncate text-xs text-ink-2">{hint}</p>}
      </div>
    </Card>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon: IconType;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-blue-500/10">
        <Icon className="size-6 text-violet-300" aria-hidden />
      </div>
      <p className="font-medium">{title}</p>
      {children && (
        <div className="mt-1 max-w-md text-sm text-ink-2">{children}</div>
      )}
    </div>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "secondary",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
}) {
  return (
    <Link href={href} className={buttonClass(variant)}>
      {children}
    </Link>
  );
}

export function buttonClass(
  variant: "primary" | "secondary" | "danger" = "secondary",
) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
    variant === "primary" &&
      "bg-gradient-to-r from-brand-violet to-brand-blue text-white shadow-lg shadow-violet-900/30 hover:brightness-110",
    variant === "secondary" &&
      "border border-line bg-white/5 text-ink hover:bg-white/10",
    variant === "danger" &&
      "border border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20",
  );
}

export const inputClass =
  "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink placeholder:text-ink-3 outline-none transition focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20";
