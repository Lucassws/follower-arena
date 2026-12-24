import { localDate } from "./schedule";

/**
 * Tema visual do jogo, do som, do ranking público e do painel. A configuração tem só duas opções:
 *   default → tudo com o visual normal (como sempre foi)
 *   theme   → o tema da data (agenda abaixo). Fora das datas, fica o visual normal.
 *
 * Partidas guardam o nome do tema no snapshot; se esse tema não existir mais no código, o vídeo refeito
 * sai com o visual normal. Tema novo: acrescente na agenda e apague do código os que já passaram.
 */
export const THEME_SETTINGS = ["default", "theme"] as const;
export type ThemeSetting = (typeof THEME_SETTINGS)[number];

/** Temas que o código sabe desenhar hoje. */
export const THEMES = ["default", "christmas", "newyear"] as const;
export type Theme = (typeof THEMES)[number];

/** Agenda: do dia `from` ao dia `to`, incluindo os dois (data de Brasília, AAAA-MM-DD). */
export const THEME_SCHEDULE: readonly { theme: Exclude<Theme, "default">; name: string; from: string; to: string }[] = [
  { theme: "christmas", name: "Natal", from: "2026-12-01", to: "2026-12-25" },
  { theme: "newyear", name: "Ano Novo", from: "2026-12-26", to: "2027-01-02" },
];

/** Configuração ("default" | "theme") + data → tema que vale. Qualquer outro valor = normal. */
export function resolveTheme(setting: string | null | undefined, date: string = localDate(new Date())): Theme {
  if (setting !== "theme") return "default";
  return THEME_SCHEDULE.find((s) => date >= s.from && date <= s.to)?.theme ?? "default";
}

/** Nome de tema vindo de fora (snapshot, URL) → tema conhecido; desconhecido = normal. */
export function parseTheme(value: unknown): Theme {
  return THEMES.find((t) => t === value) ?? "default";
}
