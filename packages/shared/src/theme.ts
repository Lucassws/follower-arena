/**
 * Tema visual do jogo, do som, do ranking público e do painel. A configuração tem só duas opções:
 *   default → tudo com o visual normal (como sempre foi)
 *   theme   → tudo com o TEMA ATUAL (abaixo)
 *
 * Só existe um tema no código por vez: quando fizer um tema novo (Ano Novo, Carnaval...), ele substitui
 * o atual e basta trocar CURRENT_THEME. Partidas antigas guardam o nome do tema no snapshot; se esse tema
 * não existir mais no código, o vídeo refeito sai com o visual normal.
 */
export const THEME_SETTINGS = ["default", "theme"] as const;
export type ThemeSetting = (typeof THEME_SETTINGS)[number];

/** Temas que o código sabe desenhar hoje. */
export type Theme = "default" | "christmas";

/** O tema que a opção "Tema" liga. */
export const CURRENT_THEME: Exclude<Theme, "default"> = "christmas";
export const CURRENT_THEME_NAME = "Natal";

export const THEME_LABELS: Record<ThemeSetting, string> = {
  default: "Normal",
  theme: `Tema (${CURRENT_THEME_NAME})`,
};

/** Configuração ("default" | "theme") → tema que vale. Qualquer outro valor = normal. */
export function resolveTheme(setting: string | null | undefined): Theme {
  return setting === "theme" ? CURRENT_THEME : "default";
}
