import type {
  EntryRequestStatus,
  FollowerEventType,
  FollowerSource,
  FollowerStatus,
  JobKind,
  JobStatus,
  MatchStatus,
  RenderStatus,
  RunStatus,
} from "@follower-arena/database";
import { DEFAULT_TIMEZONE } from "@follower-arena/shared";

export const nf = new Intl.NumberFormat("pt-BR");

export function formatDateTime(value: string | Date | null | undefined, timeZone = DEFAULT_TIMEZONE): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone }).format(new Date(value));
}

export function formatTime(value: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone }).format(new Date(value));
}

export function formatDate(value: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  // "YYYY-MM-DD" (coluna date) é uma data local: não converter fuso
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-");
    return `${d}/${m}/${y}`;
  }
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone }).format(new Date(value));
}

export function formatRelative(value: string | Date | null | undefined): string {
  if (!value) return "nunca";
  const diff = new Date(value).getTime() - Date.now();
  const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  return rtf.format(Math.round(diff / 86_400_000), "day");
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "accent";

export const FOLLOWER_STATUS: Record<FollowerStatus, { label: string; tone: Tone }> = {
  active: { label: "Ativo", tone: "good" },
  pending: { label: "Pendente", tone: "warn" },
  inactive: { label: "Inativo", tone: "neutral" },
  excluded: { label: "Excluído", tone: "bad" },
};

export const FOLLOWER_SOURCE: Record<FollowerSource, string> = {
  comment: "Comentário",
  direct_message: "Direct",
  export_import: "Arquivo exportado",
  seed: "Fictício",
};

export const EVENT_TYPE: Record<FollowerEventType, { label: string; tone: Tone }> = {
  joined: { label: "Entrou", tone: "info" },
  confirmed: { label: "Confirmou", tone: "good" },
  rejoined: { label: "Voltou", tone: "good" },
  left: { label: "Saiu", tone: "neutral" },
  excluded: { label: "Excluído", tone: "bad" },
  profile_updated: { label: "Mudou o perfil", tone: "accent" },
};

export const ENTRY_STATUS: Record<EntryRequestStatus, { label: string; tone: Tone }> = {
  received: { label: "Comentou", tone: "info" },
  dm_sent: { label: "Direct enviado", tone: "warn" },
  confirmed: { label: "Confirmado", tone: "good" },
  not_following: { label: "Não segue", tone: "bad" },
  expired: { label: "Expirou", tone: "neutral" },
  failed: { label: "Falhou", tone: "bad" },
  ignored: { label: "Ignorado", tone: "neutral" },
};

export const MATCH_STATUS: Record<MatchStatus, { label: string; tone: Tone }> = {
  scheduled: { label: "Agendada", tone: "info" },
  running: { label: "Em andamento", tone: "accent" },
  simulated: { label: "Simulada", tone: "accent" },
  rendering: { label: "Gerando vídeo", tone: "accent" },
  completed: { label: "Concluída", tone: "good" },
  failed: { label: "Falhou", tone: "bad" },
};

export const RUN_STATUS: Record<RunStatus, { label: string; tone: Tone }> = {
  running: { label: "Rodando", tone: "accent" },
  succeeded: { label: "Sucesso", tone: "good" },
  partial: { label: "Parcial", tone: "warn" },
  failed: { label: "Falhou", tone: "bad" },
};

export const JOB_KIND: Record<JobKind, string> = {
  daily_match: "Partida diária",
  manual_match: "Partida manual",
  render_video: "Refazer vídeo",
  publish_instagram: "Postar no Instagram",
};

export const JOB_STATUS: Record<JobStatus, { label: string; tone: Tone }> = {
  queued: { label: "Na fila", tone: "info" },
  running: { label: "Rodando", tone: "accent" },
  succeeded: { label: "Concluída", tone: "good" },
  failed: { label: "Falhou", tone: "bad" },
  cancelled: { label: "Cancelada", tone: "neutral" },
};

export const RENDER_STATUS: Record<RenderStatus, { label: string; tone: Tone }> = {
  queued: { label: "Na fila", tone: "info" },
  rendering: { label: "Renderizando", tone: "accent" },
  uploading: { label: "Enviando", tone: "accent" },
  completed: { label: "Pronto", tone: "good" },
  failed: { label: "Falhou", tone: "bad" },
};
