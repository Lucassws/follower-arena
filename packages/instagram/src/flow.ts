/**
 * Fluxo de inscrição: decide o que fazer com cada comentário/mensagem.
 * O estado fica no banco (funções ig_* da migration 6); aqui só a orquestração.
 */
import { renderTemplate } from "@follower-arena/shared";
import type { Database } from "@follower-arena/database";
import { InstagramApiError, type InstagramApi, type UserProfile } from "./graph";
import { hasKeyword, isLeaveCommand, wantsToEnter } from "./keyword";

type Fn<K extends keyof Database["public"]["Functions"]> = Database["public"]["Functions"][K];
type Row<K extends keyof Database["public"]["Functions"]> = Fn<K>["Returns"] extends (infer R)[] ? R : Fn<K>["Returns"];

export interface ArenaTexts {
  keyword: string;
  handle: string;
  matchTime: string;
  dmText: string;
  confirmedText: string;
  notFollowingText: string;
}

export const LEFT_TEXT =
  "Pronto, você saiu da arena e seus dados não serão mais usados nos vídeos. Se quiser voltar um dia, é só falar com a gente. 👋";

/** O que o fluxo precisa guardar/ler (implementado sobre o Supabase em store.ts). */
export interface EntryStore {
  texts(accountId: string): Promise<ArenaTexts>;
  registerComment(args: Fn<"ig_register_comment">["Args"]): Promise<Row<"ig_register_comment">>;
  markDm(entryId: string, ok: boolean, error?: string): Promise<void>;
  messageIntent(accountId: string, userId: string, hasKeyword: boolean): Promise<Fn<"ig_message_intent">["Returns"]>;
  confirmEntry(args: Fn<"ig_confirm_entry">["Args"]): Promise<Row<"ig_confirm_entry">>;
  leave(accountId: string, userId: string): Promise<string | null>;
  /** @ do último comentário dessa pessoa com a palavra-chave (plano B quando a Meta não entrega o perfil). */
  commentUsername(accountId: string, userId: string): Promise<string | null>;
  /** Baixa a foto (URL temporária da Meta) e guarda no bucket "avatars". Devolve o caminho. */
  saveAvatar(platformUserId: string, url: string): Promise<string>;
  removeAvatar(path: string): Promise<void>;
  log(level: "info" | "warn" | "error", message: string, accountId: string, context?: Record<string, unknown>): Promise<void>;
}

export interface StoredEvent {
  social_account_id: string;
  kind: "comment" | "message";
  sender_id: string;
  payload: { commentId?: string; mediaId?: string; username?: string; text?: string; mid?: string };
}

export type FlowOutcome = "done" | "ignored";

function fill(template: string, t: ArenaTexts) {
  return renderTemplate(template, { perfil: t.handle, horario: t.matchTime.slice(0, 5), palavra: t.keyword });
}

export async function handleEvent(ev: StoredEvent, store: EntryStore, api: InstagramApi): Promise<FlowOutcome> {
  const accountId = ev.social_account_id;
  const t = await store.texts(accountId);
  const text = ev.payload.text ?? "";

  if (ev.kind === "comment") {
    const { commentId, mediaId = "", username = ev.sender_id } = ev.payload;
    if (!commentId || !wantsToEnter(text, t.keyword)) return "ignored";

    const { entry_id, action } = await store.registerComment({
      p_social_account_id: accountId,
      p_comment_id: commentId,
      p_media_id: mediaId,
      p_user_id: ev.sender_id,
      p_username: username,
      p_text: text.slice(0, 500),
    });
    if (action !== "send_dm" && action !== "already_active") return "ignored";

    const reply = fill(action === "send_dm" ? t.dmText : t.confirmedText, t);
    try {
      await api.sendPrivateReply(commentId, reply);
    } catch (err) {
      await store.markDm(entry_id, false, err instanceof Error ? err.message : String(err));
      throw err;
    }
    await store.markDm(entry_id, true);
    if (action === "send_dm") await store.log("info", `Direct de inscrição enviado para @${username}`, accountId);
    return "done";
  }

  // Mensagem no direct
  if (isLeaveCommand(text)) {
    const left = await store.leave(accountId, ev.sender_id);
    if (!left) return "ignored";
    await store.log("info", "Participante saiu da arena pelo direct (SAIR)", accountId, { follower_id: left });
    await api.sendMessage(ev.sender_id, LEFT_TEXT);
    return "done";
  }

  const intent = await store.messageIntent(accountId, ev.sender_id, hasKeyword(text, t.keyword));
  if (intent === "none" || intent === "excluded") return "ignored";
  if (intent === "active") {
    await api.sendMessage(ev.sender_id, fill(t.confirmedText, t));
    return "done";
  }

  // Inscrição: dados oficiais (só disponíveis porque a pessoa mandou mensagem)
  let profile: UserProfile;
  try {
    profile = await api.getProfile(ev.sender_id);
  } catch (err) {
    if (!(err instanceof InstagramApiError && err.isProfileUnavailable)) throw err;
    // Algumas contas a Meta nunca entrega (#9010). Tentar de novo não adianta: entra com o @ do
    // comentário, sem foto (bolinha com a inicial). Não dá para conferir se segue, então confia.
    const username = await store.commentUsername(accountId, ev.sender_id);
    if (!username) {
      await store.log("warn", "Uma pessoa respondeu no direct, mas a Meta não entregou o perfil dela e não há comentário com o @", accountId, {
        sender_id: ev.sender_id,
      });
      return "ignored";
    }
    await store.log("warn", `A Meta não entregou o perfil de @${username}; entrando com o @ do comentário, sem foto`, accountId);
    profile = { username, name: null, profilePic: null, followsUs: true };
  }
  let avatarPath: string | undefined;
  if (profile.followsUs && profile.profilePic) {
    try {
      avatarPath = await store.saveAvatar(ev.sender_id, profile.profilePic);
    } catch (err) {
      // Sem foto ainda dá para participar (bolinha com a inicial); tenta de novo na reverificação
      await store.log("warn", `Não foi possível salvar a foto de @${profile.username}: ${String(err)}`, accountId);
    }
  }

  const res = await store.confirmEntry({
    p_social_account_id: accountId,
    p_user_id: ev.sender_id,
    p_username: profile.username,
    p_display_name: profile.name ?? "",
    p_follows: profile.followsUs,
    p_avatar_path: avatarPath,
    p_avatar_source_url: avatarPath ? profile.profilePic ?? undefined : undefined,
  });

  if (res.old_avatar_path) await store.removeAvatar(res.old_avatar_path).catch(() => {});
  if (res.result === "excluded") {
    if (avatarPath) await store.removeAvatar(avatarPath).catch(() => {});
    return "ignored";
  }
  if (res.result === "confirmed") {
    await store.log("info", `@${profile.username} confirmado na arena`, accountId, { follower_id: res.follower_id });
    await api.sendMessage(ev.sender_id, fill(t.confirmedText, t));
  } else {
    await store.log("info", `@${profile.username} respondeu, mas ainda não segue o perfil`, accountId);
    await api.sendMessage(ev.sender_id, fill(t.notFollowingText, t));
  }
  return "done";
}
