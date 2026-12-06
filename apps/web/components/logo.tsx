export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="size-8" aria-hidden>
        <defs>
          <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8b5cf6" />
            <stop offset="1" stopColor="#3b82f6" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="26" fill="none" stroke="url(#logo-g)" strokeWidth="6" />
        <circle cx="25" cy="28" r="7" fill="#8b5cf6" />
        <circle cx="40" cy="27" r="6" fill="#3b82f6" />
        <circle cx="33" cy="42" r="6.5" fill="#a78bfa" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight">
        Follower <span className="bg-gradient-to-r from-violet-400 to-blue-400 bg-clip-text text-transparent">Arena</span>
      </span>
    </div>
  );
}
