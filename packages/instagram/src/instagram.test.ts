import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type ArenaTexts, type EntryStore, handleEvent, LEFT_TEXT, type StoredEvent } from "./flow";
import { InstagramApiError, type InstagramApi, type UserProfile } from "./graph";
import { hasKeyword, isLeaveCommand, wantsToEnter } from "./keyword";
import { parseWebhook, verifySignature } from "./webhook";

describe("palavra-chave", () => {
  it.each([
    ["ARENA", true],
    ["quero entrar na arena!!", true],
    ["#Arena 🔥", true],
    ["Arêna", true],
    ["arenaaaaa", true],
    ["areena", true],
    ["AAARRREEENNNAAA!!!", true],
    ["arenna", true],
    ["arema", true],
    ["arna", true],
    ["aerna", true],
    ["arenas", true],
    ["ar ena", true],
    ["A R E N A", true],
    ["queroarena", true],
    ["𝐀𝐫𝐞𝐧𝐚", true],
    ["areia", false],
    ["a rena do papai noel", false],
    ["morena linda", false],
    ["antena", false],
    ["@follower.arena1 que legal", false],
    ["", false],
  ])("%s → %s", (text, expected) => expect(hasKeyword(text, "ARENA")).toBe(expected));

  it("palavra-chave curta: aceita letra repetida, mas não erro nem palavra grudada", () => {
    expect(hasKeyword("euuuu", "EU")).toBe(true);
    expect(hasKeyword("meu", "EU")).toBe(false);
    expect(hasKeyword("ei", "EU")).toBe(false);
  });

  it.each([
    ["Eu", true],
    ["euuu 🔥🔥", true],
    ["EU EU EU", true],
    ["eu quero!!", true],
    ["quero participar", true],
    ["como faço pra entrar?", true],
    ["eu também", true],
    ["@amigo eu", true],
    ["arenaaa", true],
    ["eu acho que foi roubado", false],
    ["eu ganhei ontem", false],
    ["não quero", false],
    ["meu deus", false],
    ["que jogo", false],
    ["sim", false],
    ["🔥🔥", false],
  ])("quer entrar? %s → %s", (text, expected) => expect(wantsToEnter(text, "ARENA")).toBe(expected));

  it("SAIR só quando a mensagem é só isso", () => {
    expect(isLeaveCommand("sair")).toBe(true);
    expect(isLeaveCommand(" Sair! ")).toBe(true);
    expect(isLeaveCommand("não quero sair")).toBe(false);
  });
});

describe("webhook", () => {
  it("assinatura: aceita a certa, recusa a errada ou ausente", () => {
    const body = '{"object":"instagram"}';
    const sig = "sha256=" + createHmac("sha256", "segredo").update(body).digest("hex");
    expect(verifySignature(body, sig, "segredo")).toBe(true);
    expect(verifySignature(body + " ", sig, "segredo")).toBe(false);
    expect(verifySignature(body, sig, "outro")).toBe(false);
    expect(verifySignature(body, null, "segredo")).toBe(false);
    expect(verifySignature(body, "sha256=zz", "segredo")).toBe(false);
  });

  it("lê comentários e mensagens; ignora o que a própria conta fez", () => {
    const events = parseWebhook({
      object: "instagram",
      entry: [
        {
          id: "BIZ",
          time: 1,
          changes: [
            { field: "comments", value: { from: { id: "U1", username: "ana" }, comment_id: "C1", text: "ARENA", media: { id: "M1" } } },
            { field: "comments", value: { from: { id: "BIZ", username: "eu" }, comment_id: "C2", text: "obrigado" } },
            { field: "mentions", value: {} },
          ],
          messaging: [
            { sender: { id: "U1" }, recipient: { id: "BIZ" }, message: { mid: "m1", text: "oi" } },
            { sender: { id: "BIZ" }, recipient: { id: "U1" }, message: { mid: "m2", text: "eco", is_echo: true } },
            { sender: { id: "U2" }, recipient: { id: "BIZ" }, message: { mid: "m3", is_deleted: true } },
            { sender: { id: "U3" }, recipient: { id: "BIZ" }, message: { mid: "m4", attachments: [{}] } },
          ],
        },
      ],
    });
    expect(events).toEqual([
      { kind: "comment", accountId: "BIZ", key: "comment:C1", senderId: "U1", username: "ana", commentId: "C1", mediaId: "M1", text: "ARENA" },
      { kind: "message", accountId: "BIZ", key: "message:m1", senderId: "U1", mid: "m1", text: "oi" },
      { kind: "message", accountId: "BIZ", key: "message:m4", senderId: "U3", mid: "m4", text: "" },
    ]);
  });

  it("corpo estranho não quebra", () => {
    expect(parseWebhook(null)).toEqual([]);
    expect(parseWebhook({ object: "page", entry: [] })).toEqual([]);
    expect(parseWebhook({ object: "instagram", entry: [{ id: "X", changes: "?" }] })).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
// Fluxo com banco e API falsos
// -----------------------------------------------------------------------------
const TEXTS: ArenaTexts = {
  keyword: "ARENA",
  handle: "meuperfil",
  matchTime: "20:00:00",
  dmText: "Responda para entrar",
  confirmedText: "Confirmado! Partida às {horario}",
  notFollowingText: "Siga @{perfil} e responda de novo",
};

function setup(opts: { action?: string; intent?: string; profile?: Partial<UserProfile>; confirm?: string; leave?: string | null; commentUsername?: string | null } = {}) {
  const sent: string[] = [];
  const calls: string[] = [];
  const api: InstagramApi = {
    async sendPrivateReply(commentId, text) {
      sent.push(`reply:${commentId}:${text}`);
    },
    async sendMessage(userId, text) {
      sent.push(`dm:${userId}:${text}`);
    },
    async getProfile() {
      return { username: "ana", name: "Ana", profilePic: "https://cdn/x.jpg", followsUs: true, ...opts.profile };
    },
  };
  const store: EntryStore = {
    texts: async () => TEXTS,
    registerComment: async () => ({ entry_id: "E1", action: (opts.action ?? "send_dm") as never }),
    markDm: async (_id, ok) => void calls.push(`markDm:${ok}`),
    messageIntent: async () => (opts.intent ?? "entry") as never,
    confirmEntry: async (a) => {
      calls.push(`confirm:${a.p_username}:${a.p_follows}:${a.p_avatar_path ?? "-"}`);
      return { result: (opts.confirm ?? (a.p_follows ? "confirmed" : "not_following")) as never, follower_id: "F1", old_avatar_path: null };
    },
    leave: async () => opts.leave ?? null,
    commentUsername: async () => (opts.commentUsername === undefined ? "rf.rafaxz" : opts.commentUsername),
    saveAvatar: async (id) => `instagram/${id}.jpg`,
    removeAvatar: async (p) => void calls.push(`remove:${p}`),
    log: async () => {},
  };
  return { api, store, sent, calls };
}

const commentEv = (text = "ARENA"): StoredEvent => ({
  social_account_id: "A",
  kind: "comment",
  sender_id: "U1",
  payload: { commentId: "C1", mediaId: "M1", username: "ana", text },
});
const messageEv = (text = "oi"): StoredEvent => ({ social_account_id: "A", kind: "message", sender_id: "U1", payload: { mid: "m1", text } });

describe("fluxo de inscrição", () => {
  it("comentário com a palavra → resposta privada pedindo para responder", async () => {
    const s = setup();
    expect(await handleEvent(commentEv("quero #arena"), s.store, s.api)).toBe("done");
    expect(s.sent).toEqual(["reply:C1:Responda para entrar"]);
    expect(s.calls).toEqual(["markDm:true"]);
  });

  it("comentário 'euuu' → recebe o direct; no direct, 'eu' sozinho não conta como palavra-chave", async () => {
    const s = setup();
    expect(await handleEvent(commentEv("euuu"), s.store, s.api)).toBe("done");
    expect(s.sent).toEqual(["reply:C1:Responda para entrar"]);
    let seen: boolean | undefined;
    s.store.messageIntent = async (_a, _u, kw) => ((seen = kw), "none" as never);
    await handleEvent(messageEv("eu"), s.store, s.api);
    expect(seen).toBe(false);
  });

  it("comentário sem a palavra → nada", async () => {
    const s = setup();
    expect(await handleEvent(commentEv("lindo post"), s.store, s.api)).toBe("ignored");
    expect(s.sent).toEqual([]);
  });

  it("falha no envio → registra e lança (vai tentar de novo)", async () => {
    const s = setup();
    s.api.sendPrivateReply = async () => {
      throw new Error("fora do ar");
    };
    await expect(handleEvent(commentEv(), s.store, s.api)).rejects.toThrow("fora do ar");
    expect(s.calls).toEqual(["markDm:false"]);
  });

  it("resposta no direct seguindo → foto salva, confirmado, mensagem com o horário", async () => {
    const s = setup();
    expect(await handleEvent(messageEv(), s.store, s.api)).toBe("done");
    expect(s.calls).toEqual(["confirm:ana:true:instagram/U1.jpg"]);
    expect(s.sent).toEqual(["dm:U1:Confirmado! Partida às 20:00"]);
  });

  it("resposta sem seguir → pede para seguir; não guarda foto", async () => {
    const s = setup({ profile: { followsUs: false } });
    await handleEvent(messageEv(), s.store, s.api);
    expect(s.calls).toEqual(["confirm:ana:false:-"]);
    expect(s.sent).toEqual(["dm:U1:Siga @meuperfil e responda de novo"]);
  });

  it("conversa normal (sem inscrição aberta) → o sistema não responde", async () => {
    const s = setup({ intent: "none" });
    expect(await handleEvent(messageEv("oi, tudo bem?"), s.store, s.api)).toBe("ignored");
    expect(s.sent).toEqual([]);
  });

  it("SAIR → sai e recebe a confirmação", async () => {
    const s = setup({ leave: "F1" });
    expect(await handleEvent(messageEv("Sair"), s.store, s.api)).toBe("done");
    expect(s.sent).toEqual([`dm:U1:${LEFT_TEXT}`]);
  });

  it("excluído que responde → apaga a foto recém-baixada e não responde", async () => {
    const s = setup({ confirm: "excluded" });
    expect(await handleEvent(messageEv(), s.store, s.api)).toBe("ignored");
    expect(s.calls).toContain("remove:instagram/U1.jpg");
    expect(s.sent).toEqual([]);
  });
  it("Meta não entrega o perfil (#9010) → entra com o @ do comentário, sem foto", async () => {
    const s = setup();
    s.api.getProfile = async () => {
      throw new InstagramApiError("(#9010) No matching Instagram user", 400, 9010);
    };
    expect(await handleEvent(messageEv("Sim"), s.store, s.api)).toBe("done");
    expect(s.calls).toEqual(["confirm:rf.rafaxz:true:-"]);
    expect(s.sent).toEqual(["dm:U1:Confirmado! Partida às 20:00"]);
  });

  it("#9010 sem comentário guardado → não trava nem tenta de novo", async () => {
    const s = setup({ commentUsername: null });
    s.api.getProfile = async () => {
      throw new InstagramApiError("(#9010) No matching Instagram user", 400, 9010);
    };
    expect(await handleEvent(messageEv("ARENA"), s.store, s.api)).toBe("ignored");
    expect(s.sent).toEqual([]);
  });

  it("outro erro ao ler o perfil → lança (vai tentar de novo)", async () => {
    const s = setup();
    s.api.getProfile = async () => {
      throw new InstagramApiError("fora do ar", 500, 2);
    };
    await expect(handleEvent(messageEv("Sim"), s.store, s.api)).rejects.toThrow("fora do ar");
  });
});
