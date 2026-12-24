/** Chapéu de festa desenhado (para colocar por cima da foto do campeão no Ano Novo). */
export function PartyHat({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 96" className={className} aria-hidden>
      <path d="M10 84 L70 84 L40 12 Z" fill="#fff" />
      <path d="M12 79 L66 74 L62 65 L17 68 Z" fill="#d4a017" />
      <path d="M22 56 L56 50 L52 41 L27 44 Z" fill="#d4a017" />
      <path d="M32 32 L47 28 L43 19 L37 20 Z" fill="#d4a017" />
      <path d="M10 84 L70 84 L40 12 Z" fill="none" stroke="#8a5a00" strokeWidth="2" />
      <rect x="6" y="80" width="68" height="10" rx="5" fill="#f3d06b" stroke="#8a5a00" />
      <circle cx="40" cy="12" r="9" fill="#d4a017" />
      <circle cx="37" cy="9" r="3" fill="#fff" />
    </svg>
  );
}
