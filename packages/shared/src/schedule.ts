import { TZDate } from "@date-fns/tz";
import { addDays, format } from "date-fns";

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

/** "HH:mm" ou "HH:mm:ss" → [hora, minuto] */
export function parseMatchTime(value: string): [number, number] {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) throw new Error(`horário inválido: "${value}"`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) throw new Error(`horário inválido: "${value}"`);
  return [hours, minutes];
}

/** Data local (YYYY-MM-DD) de um instante no fuso informado. Usada como match_date. */
export function localDate(instant: Date, timeZone = DEFAULT_TIMEZONE): string {
  return format(new TZDate(instant, timeZone), "yyyy-MM-dd");
}

/** Instante (UTC) em que acontece a partida de uma data local. */
export function matchInstant(date: string, matchTime: string, timeZone = DEFAULT_TIMEZONE): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = parseMatchTime(matchTime);
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, timeZone).getTime());
}

export interface NextMatchOptions {
  timeZone?: string;
  /** Datas locais (YYYY-MM-DD) que já têm partida diária concluída ou em andamento. */
  datesAlreadyPlayed?: ReadonlySet<string>;
}

/** Próximo horário de partida a partir de `now`. */
export function nextMatchAt(now: Date, matchTime: string, opts: NextMatchOptions = {}): { date: string; at: Date } {
  const timeZone = opts.timeZone ?? DEFAULT_TIMEZONE;
  let date = localDate(now, timeZone);
  for (let i = 0; i < 3; i++) {
    const at = matchInstant(date, matchTime, timeZone);
    if (at.getTime() > now.getTime() && !opts.datesAlreadyPlayed?.has(date)) {
      return { date, at };
    }
    date = localDate(addDays(new TZDate(at, timeZone), 1), timeZone);
  }
  const at = matchInstant(date, matchTime, timeZone);
  return { date, at };
}
