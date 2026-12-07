/**
 * Ajuda a configurar o robô do Telegram sem montar URL no navegador:
 *
 *   npm run telegram
 *
 * 1. Confere se o TELEGRAM_BOT_TOKEN do .env é válido (não mostra o token na tela).
 * 2. Mostra o número da conversa (TELEGRAM_CHAT_ID) de quem mandou mensagem para o robô.
 * 3. Se o TELEGRAM_CHAT_ID já estiver preenchido, manda uma mensagem de teste.
 */
import { loadRootEnv } from "./config";

loadRootEnv();

interface TgResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
const chatId = (process.env.TELEGRAM_CHAT_ID ?? "").trim();

async function call<T>(method: string, body?: object): Promise<TgResponse<T>> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  return (await res.json()) as TgResponse<T>;
}

async function main() {
  if (!token) {
    console.log("❌ Não achei TELEGRAM_BOT_TOKEN no .env.");
    console.log("   Abra com: notepad .env  e adicione a linha (sem # na frente):");
    console.log("   TELEGRAM_BOT_TOKEN=o-token-que-o-BotFather-mandou");
    return;
  }
  if (!/^\d+:[\w-]{30,}$/.test(token)) {
    console.log("⚠️  O token no .env não parece completo. Ele tem o formato 123456789:AAH... (números, dois-pontos, letras).");
    console.log("   Confira se não ficou espaço, aspas ou pedaço faltando.");
  }

  const me = await call<{ username: string; first_name: string }>("getMe");
  if (!me.ok) {
    console.log(`❌ O Telegram não reconheceu o token (${me.error_code} ${me.description}).`);
    console.log("   Copie de novo o token no @BotFather (/mybots → seu robô → API Token) e cole no .env.");
    return;
  }
  console.log(`✅ Token certo: robô @${me.result!.username} (${me.result!.first_name})`);

  const updates = await call<Array<{ message?: { chat: { id: number; first_name?: string; username?: string; type: string } } }>>(
    "getUpdates",
  );
  const chats = new Map<number, string>();
  for (const u of updates.result ?? []) {
    const c = u.message?.chat;
    if (c && c.type === "private") chats.set(c.id, c.username ? `@${c.username}` : (c.first_name ?? ""));
  }

  if (!chatId) {
    if (!chats.size) {
      console.log(`\n📭 Ninguém mandou mensagem para o robô ainda (ou faz mais de 24 h).`);
      console.log(`   No Telegram, abra https://t.me/${me.result!.username}, toque em Iniciar, mande "oi" e rode este comando de novo.`);
      console.log("   (É normal o robô não responder: ele só envia os avisos.)");
      return;
    }
    console.log("\nAchei estas conversas. Copie o número da SUA para o .env:");
    for (const [id, name] of chats) console.log(`   TELEGRAM_CHAT_ID=${id}    ← ${name}`);
    console.log("\nDepois de salvar o .env, rode este comando de novo para receber uma mensagem de teste.");
    return;
  }

  const sent = await call("sendMessage", { chat_id: chatId, text: "✅ Follower Arena: avisos ligados! Os vídeos vão chegar aqui." });
  if (sent.ok) {
    console.log(`✅ Mensagem de teste enviada para a conversa ${chatId}. Confira o Telegram!`);
    console.log("   Agora feche o worker e rode de novo: npm run worker");
  } else {
    console.log(`❌ Não consegui mandar para TELEGRAM_CHAT_ID=${chatId} (${sent.description}).`);
    if (chats.size) for (const [id, name] of chats) console.log(`   Talvez seja este: TELEGRAM_CHAT_ID=${id}    ← ${name}`);
    else console.log(`   Abra https://t.me/${me.result!.username}, toque em Iniciar, mande "oi" e rode de novo.`);
  }
}

main().catch((err) => {
  console.log(`❌ Erro ao falar com o Telegram: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
