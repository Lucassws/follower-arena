export const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';

export const COLORS = {
  bg: 0x06060f,
  violet: 0x8b5cf6,
  violetLight: 0xc4b5fd,
  blue: 0x3b82f6,
  danger: 0xef4444,
  gold: 0xfacc15,
  silver: 0xd1d5db,
  bronze: 0xd97706,
  white: 0xffffff,
};

export const MEDALS = [
  { color: COLORS.gold, css: "#facc15", label: "1º LUGAR" },
  { color: COLORS.silver, css: "#e5e7eb", label: "2º LUGAR" },
  { color: COLORS.bronze, css: "#f59e0b", label: "3º LUGAR" },
] as const;

export const nf = new Intl.NumberFormat("pt-BR");

export const CAUSE_TEXT = {
  fell: "caiu da arena",
  spike: "estourou no espinho",
  knockout: "foi nocauteado",
} as const;

/** Cor do anel de vida: verde → amarelo → vermelho. */
export function hpColor(hp: number): number {
  if (hp > 60) return 0x22c55e;
  if (hp > 30) return 0xfacc15;
  return 0xef4444;
}
