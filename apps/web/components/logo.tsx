export function Logo({ christmas = false }: { christmas?: boolean }) {
  const [a, b, c] = christmas
    ? ["#ef4444", "#22c55e", "#facc15"]
    : ["#8b5cf6", "#3b82f6", "#a78bfa"];
  const id = christmas ? "logo-g-natal" : "logo-g";
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="size-8 overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        </defs>
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="6"
        />
        <circle cx="25" cy="28" r="7" fill={a} />
        <circle cx="40" cy="27" r="6" fill={b} />
        <circle cx="33" cy="42" r="6.5" fill={c} />
        {christmas && (
          // Gorrinho de Natal no anel
          <g transform="translate(22 -6) rotate(18)">
            <path
              d="M0 16 C2 4 14 -2 26 4 C30 6 34 10 36 14 C30 10 26 10 24 12 L26 16 Z"
              fill="#dc2626"
            />
            <circle cx="36" cy="14" r="4" fill="#fff" />
            <rect x="-3" y="13" width="31" height="7" rx="3.5" fill="#fff" />
          </g>
        )}
      </svg>
      <span className="text-[15px] font-semibold tracking-tight">
        Follower{" "}
        <span className="bg-gradient-to-r from-violet-400 to-blue-400 bg-clip-text text-transparent">
          Arena
        </span>
      </span>
    </div>
  );
}
