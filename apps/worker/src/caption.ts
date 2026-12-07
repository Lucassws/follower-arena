/**
 * Legenda pronta para o post do Instagram (chega no Telegram logo depois do vídeo).
 */
export interface CaptionInput {
  date: string; // AAAA-MM-DD
  participants: number;
  podium: { position: number; username: string }[];
  handle: string; // perfil da arena, com ou sem @
  keyword: string; // palavra para entrar (ex.: ARENA)
  matchTime?: string | null; // "21:00:00"
}

export function buildCaption(c: CaptionInput): string {
  const date = c.date.split("-").reverse().join("/");
  const handle = c.handle.replace(/^@/, "");
  const by = (p: number) => c.podium.find((x) => x.position === p)?.username;
  const place = ["🏆 Campeão", "🥈 2º lugar", "🥉 3º lugar"];
  const podium = [1, 2, 3]
    .map((p, i) => (by(p) ? `${place[i]}: @${by(p)}` : null))
    .filter(Boolean)
    .join("\n");
  const n = c.participants.toLocaleString("pt-BR");
  const hour = c.matchTime ? ` às ${Number(c.matchTime.slice(0, 2))}h${c.matchTime.slice(3, 5) === "00" ? "" : c.matchTime.slice(3, 5)}` : "";

  return [
    `⚔️ ARENA DE ${date} ⚔️`,
    "",
    `${n} seguidores entraram na arena e só um sobreviveu! 💥`,
    "",
    podium,
    "",
    "Parabéns aos vencedores! 👏",
    "",
    "Quer virar uma bolinha na próxima batalha? 👇",
    `1️⃣ Siga @${handle}`,
    `2️⃣ Comente ${c.keyword.toUpperCase()} no último post`,
    "",
    `Tem batalha nova todo dia${hour}! 🔥`,
    "",
    "#followerarena #arena #batalha #desafio #seguidores #reels",
  ].join("\n");
}
