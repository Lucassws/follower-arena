import { AVATARS_BUCKET, type Json } from "@follower-arena/database";
import type { ServiceClient } from "@follower-arena/database/server";
import type { ArenaTexts, EntryStore } from "./flow";

const MAX_AVATAR_BYTES = 512 * 1024;
const AVATAR_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function check<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  if (res.data === null || res.data === undefined) throw new Error(`${what}: sem resposta`);
  return res.data as NonNullable<T>;
}

/** Baixa a foto de perfil (link temporário da Meta) com limites de tempo, tipo e tamanho. */
export async function downloadAvatar(url: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  if (!/^https:\/\//.test(url)) throw new Error("URL da foto inválida");
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ao baixar a foto`);
  const contentType = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
  if (!AVATAR_TYPES[contentType]) throw new Error(`tipo de imagem não aceito: ${contentType || "?"}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_AVATAR_BYTES) throw new Error("foto maior que 512 KB");
  return { bytes, contentType };
}

/** Implementação do EntryStore sobre o Supabase (service role). */
export function supabaseStore(db: ServiceClient): EntryStore {
  const textCache = new Map<string, ArenaTexts>();
  return {
    async texts(accountId) {
      const cached = textCache.get(accountId);
      if (cached) return cached;
      const s = check(
        await db
          .from("application_settings")
          .select("entry_keyword, match_time, entry_dm_text, entry_confirmed_text, entry_not_following_text")
          .eq("social_account_id", accountId)
          .single(),
        "Configurações da arena",
      );
      const a = check(await db.from("social_accounts").select("handle").eq("id", accountId).single(), "Conta");
      const t: ArenaTexts = {
        keyword: s.entry_keyword,
        handle: a.handle,
        matchTime: s.match_time,
        dmText: s.entry_dm_text,
        confirmedText: s.entry_confirmed_text,
        notFollowingText: s.entry_not_following_text,
      };
      textCache.set(accountId, t);
      return t;
    },
    async registerComment(args) {
      return check(await db.rpc("ig_register_comment", args), "Registrar comentário")[0]!;
    },
    async markDm(entryId, ok, error) {
      const { error: e } = await db.rpc("ig_mark_dm", { p_entry_id: entryId, p_ok: ok, p_error: error });
      if (e) throw new Error(`Marcar direct: ${e.message}`);
    },
    async messageIntent(accountId, userId, kw) {
      return check(
        await db.rpc("ig_message_intent", { p_social_account_id: accountId, p_user_id: userId, p_has_keyword: kw }),
        "Ler inscrição",
      );
    },
    async confirmEntry(args) {
      return check(await db.rpc("ig_confirm_entry", args), "Confirmar inscrição")[0]!;
    },
    async leave(accountId, userId) {
      const { data, error } = await db.rpc("ig_leave", { p_social_account_id: accountId, p_user_id: userId });
      if (error) throw new Error(`Sair da arena: ${error.message}`);
      return data;
    },
    async commentUsername(accountId, userId) {
      const { data, error } = await db
        .from("entry_requests")
        .select("username")
        .eq("social_account_id", accountId)
        .eq("platform_user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`Ler comentário: ${error.message}`);
      return data?.username || null;
    },
    async saveAvatar(platformUserId, url) {
      const { bytes, contentType } = await downloadAvatar(url);
      const safeId = platformUserId.replace(/[^\w-]/g, "");
      const path = `instagram/${safeId}-${Date.now().toString(36)}.${AVATAR_TYPES[contentType]}`;
      const { error } = await db.storage
        .from(AVATARS_BUCKET)
        .upload(path, bytes, { contentType, cacheControl: "31536000", upsert: false });
      if (error) throw new Error(`upload da foto: ${error.message}`);
      return path;
    },
    async removeAvatar(path) {
      await db.storage.from(AVATARS_BUCKET).remove([path]);
    },
    async log(level, message, accountId, context = {}) {
      console.log(`${new Date().toISOString()} [instagram/${level}] ${message}`);
      await db
        .from("automation_logs")
        .insert({ source: "instagram", level, message, social_account_id: accountId, context: context as Json });
    },
  };
}
