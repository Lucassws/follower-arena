import { addDays } from "date-fns";
import { localDate, matchInstant } from "@follower-arena/shared";

/**
 * Se o computador estava desligado no horário, a partida ainda roda quando ele ligar,
 * desde que seja até 12 h depois do horário marcado. Depois disso o dia é pulado.
 */
export const CATCH_UP_HOURS = 12;

export interface ScheduleSettings {
  automation_enabled: boolean;
  match_time: string;
  timezone: string;
}

/** Data (YYYY-MM-DD) da partida diária que deveria estar rodando agora, ou null. */
export function dueDailyMatch(now: Date, s: ScheduleSettings, catchUpHours = CATCH_UP_HOURS): string | null {
  if (!s.automation_enabled) return null;
  const today = localDate(now, s.timezone);
  const yesterday = localDate(addDays(now, -1), s.timezone);
  for (const date of [today, yesterday]) {
    const at = matchInstant(date, s.match_time, s.timezone).getTime();
    const late = now.getTime() - at;
    if (late >= 0 && late <= catchUpHours * 3_600_000) return date;
  }
  return null;
}

/** Chave de idempotência: no máximo uma tarefa diária por arena e data. */
export const dailyJobKey = (accountId: string, date: string) => `daily:${accountId}:${date}`;
