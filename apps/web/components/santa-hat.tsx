/** Gorrinho de Natal desenhado (para colocar por cima da foto do campeão). */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 80" className={className} aria-hidden>
      <path
        d="M6 62 C10 26 40 6 70 18 C80 22 90 34 94 46 C84 38 74 38 70 42 L72 62 Z"
        fill="#dc2626"
      />
      <path
        d="M48 58 C56 40 66 30 94 46 C80 40 72 44 70 50 L70 60 Z"
        fill="#b91c1c"
      />
      <circle cx="94" cy="47" r="9" fill="#fff" />
      <rect x="0" y="56" width="80" height="18" rx="9" fill="#fff" />
      <rect x="0" y="66" width="80" height="8" rx="4" fill="#e5e7eb" />
    </svg>
  );
}
