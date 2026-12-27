import type { Theme } from "@follower-arena/shared";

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

export type ThemeName = Theme;

/** Cores e enfeites que mudam com o tema (só o visual: a física é a mesma). */
export interface Palette {
  christmas: boolean;
  newyear: boolean;
  /** Fundo claro: brilho "somado" some no branco, então as faíscas usam cor normal. */
  light: boolean;
  /** Textos sobre o fundo: cor, contorno, número grande, eliminados. */
  ink: string;
  number: string;
  numberStroke: string;
  elim: string;
  /** Véu atrás dos textos da introdução e do pódio. */
  introDim: [number, number];
  podiumDim: [number, number];
  introStroke: string;
  /** Faixa escura quando a arena fecha. */
  shrink: [number, number];
  bgStops: [string, string, string];
  glows: readonly (readonly [number, number, number, string])[];
  floor: [string, string];
  floorLines: string;
  wall: number;
  wallGlow: number;
  wallInner: number;
  gapCap: number;
  title: string;
  stroke: string;
  strokeDark: string;
  accentCss: string;
  flash: [number, number, number];
  sparks: number;
  bumper: { glow: number; fill: number; line: number; core: number };
  spinner: { glow: number; bar: number; stripe: number | null };
  confetti: number[];
  ribbons: [number, number];
}

export const PALETTES: Record<ThemeName, Palette> = {
  default: {
    christmas: false,
    newyear: false,
    light: false,
    ink: "#ffffff",
    number: "#ffffff",
    numberStroke: "#6d28d9",
    elim: "#fca5a5",
    introDim: [0x05050d, 0.55],
    podiumDim: [0x05050d, 0.88],
    introStroke: "#4c1d95",
    shrink: [0x05050d, 0.78],
    bgStops: ["#120a2e", "#07071a", "#0a1330"],
    glows: [
      [100, 150, 700, "rgba(139,92,246,0.22)"],
      [1000, 1900, 800, "rgba(236,72,153,0.16)"],
    ],
    floor: ["#1b1640", "#0d0b24"],
    floorLines: "rgba(196,181,253,0.07)",
    wall: COLORS.violet,
    wallGlow: COLORS.violet,
    wallInner: 0xe9d5ff,
    gapCap: COLORS.danger,
    title: "#c4b5fd",
    stroke: "#6d28d9",
    strokeDark: "#4c1d95",
    accentCss: "#c4b5fd",
    flash: [139, 92, 246],
    sparks: 0xc4b5fd,
    bumper: { glow: COLORS.blue, fill: 0x1e3a8a, line: 0x60a5fa, core: 0xbfdbfe },
    spinner: { glow: COLORS.violet, bar: 0xa78bfa, stripe: null },
    confetti: [0xfacc15, 0x8b5cf6, 0x3b82f6, 0xf472b6, 0x34d399, 0xffffff],
    ribbons: [0x1d4ed8, 0x7c3aed],
  },
  christmas: {
    christmas: true,
    newyear: false,
    light: false,
    ink: "#ffffff",
    number: "#ffffff",
    numberStroke: "#b91c1c",
    elim: "#fca5a5",
    introDim: [0x05050d, 0.55],
    podiumDim: [0x1f050b, 0.88],
    introStroke: "#7f1d1d",
    shrink: [0x05050d, 0.78],
    bgStops: ["#4a0b14", "#22050b", "#0b2416"],
    glows: [
      [120, 160, 760, "rgba(239,68,68,0.32)"],
      [980, 1880, 820, "rgba(34,197,94,0.20)"],
      [900, 300, 420, "rgba(250,204,21,0.10)"],
    ],
    floor: ["#3a0d16", "#16060b"],
    floorLines: "rgba(255,255,255,0.07)",
    wall: 0xdc2626,
    wallGlow: 0xef4444,
    wallInner: 0xffffff,
    gapCap: 0xfacc15,
    title: "#fecaca",
    stroke: "#b91c1c",
    strokeDark: "#7f1d1d",
    accentCss: "#fca5a5",
    flash: [220, 38, 38],
    sparks: 0xfde68a,
    bumper: { glow: 0x22c55e, fill: 0x14532d, line: 0x4ade80, core: 0xfde68a },
    spinner: { glow: 0xef4444, bar: 0xffffff, stripe: 0xdc2626 },
    confetti: [0xdc2626, 0x16a34a, 0xfacc15, 0xffffff, 0xef4444, 0x4ade80],
    ribbons: [0xb91c1c, 0x15803d],
  },
  newyear: {
    christmas: false,
    newyear: true,
    light: true,
    ink: "#6b4500",
    number: "#b07a00",
    numberStroke: "#ffffff",
    elim: "#b91c1c",
    introDim: [0xfffaf0, 0.8],
    podiumDim: [0xfffaf0, 0.94],
    introStroke: "#ffffff",
    shrink: [0xf5e6bd, 1],
    bgStops: ["#ffffff", "#fffdf8", "#fdf3d9"],
    glows: [
      [120, 160, 760, "rgba(250,204,21,0.16)"],
      [980, 1880, 820, "rgba(250,204,21,0.18)"],
    ],
    // Piso escuro (só o círculo): no branco, as fotos claras sumiam
    floor: ["#4a3416", "#2a1c0a"],
    floorLines: "rgba(243,208,107,0.16)",
    wall: 0xd4a017,
    wallGlow: 0xd4a017,
    wallInner: 0xfff3c4,
    gapCap: 0xdc2626,
    title: "#8a5a00",
    stroke: "#8a5a00",
    strokeDark: "#ffffff",
    accentCss: "#8a5a00",
    flash: [255, 226, 130],
    sparks: 0xd97706,
    bumper: { glow: 0xd4a017, fill: 0xd4a017, line: 0x8a5a00, core: 0xffffff },
    spinner: { glow: 0xd4a017, bar: 0xb8860b, stripe: 0xfff3c4 },
    confetti: [0xd4a017, 0xf3d06b, 0xb8860b, 0xe11d48, 0x2563eb, 0x059669],
    ribbons: [0xb8860b, 0xdc2626],
  },
};
