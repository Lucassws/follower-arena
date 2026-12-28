import { z } from "zod";
import { parseMatchTime } from "./schedule";
import { THEME_SETTINGS } from "./theme";

const text = (max: number) => z.string().trim().min(1, "Obrigatório").max(max, `Máximo de ${max} caracteres`);

const isValidTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Configurações editáveis de uma arena (espelha application_settings). */
export const arenaSettingsSchema = z.object({
  automation_enabled: z.boolean(),
  auto_publish: z.boolean().default(false),
  match_time: z.string().refine((v) => {
    try {
      parseMatchTime(v);
      return true;
    } catch {
      return false;
    }
  }, "Horário inválido (use HH:MM)"),
  timezone: z.string().refine(isValidTimeZone, "Fuso horário inválido"),
  max_participants: z.coerce.number().int().min(2).max(1_000_000),
  game_speed: z.coerce.number().min(0.25).max(3),
  obstacle_count: z.coerce.number().int().min(0).max(30),
  sound_enabled: z.boolean(),
  sound_volume: z.coerce.number().int().min(0).max(100),
  video_duration_seconds: z.coerce.number().int().min(15).max(180),
  label_threshold: z.coerce.number().int().min(0).max(5000),
  visual_theme: z.enum(THEME_SETTINGS).default("default"),
  entry_keyword: z
    .string()
    .trim()
    .min(1, "Obrigatório")
    .max(30)
    .regex(/^[\p{L}\p{N}_#-]+$/u, "Use uma palavra só, sem espaços"),
  intro_text: text(120),
  champion_text: text(120),
  outro_text: text(200),
  entry_dm_text: text(900),
  entry_confirmed_text: text(900),
  entry_not_following_text: text(900),
});

export type ArenaSettingsInput = z.infer<typeof arenaSettingsSchema>;

/** Variáveis disponíveis nos textos: {participantes}, {palavra}, {horario}, {campeao}, {perfil} */
export function renderTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in vars ? String(vars[key]) : whole,
  );
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("pt-BR").format(n);
}
