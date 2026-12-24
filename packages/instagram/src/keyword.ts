/** Maiúsculas, sem acento e sem letras "enfeitadas": "Arêna" e "𝐀𝐫𝐞𝐧𝐚" → "ARENA". */
function normalize(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}+/gu, "").toUpperCase();
}

/** Letras repetidas viram uma só: "ARENAAAA" → "ARENA", "EUUU" → "EU". */
const squeeze = (word: string) => word.replace(/(.)\1+/gu, "$1");

const words = (text: string) => normalize(text).split(/[^\p{L}\p{N}_-]+/u).filter(Boolean);

/** Palavras de verdade a uma letra de "ARENA": não são erro de digitação. */
const NOT_TYPOS = new Set(["AREIA", "AMENA", "ATENA", "AVENA", "AREPA"]);

/** Diferença de uma letra só: trocada, faltando, sobrando ou duas vizinhas invertidas. */
function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

/**
 * O texto tem a palavra-chave, mesmo escrita de outro jeito?
 * Aceita letras repetidas ("arenaaaa", "areena"), um erro de digitação ("arema"), letras separadas
 * ("a r e n a") e a palavra grudada em outra ("queroarena"). Palavras-chave curtas (menos de 5
 * letras) não aceitam erro nem palavra grudada: pegariam muita conversa por engano.
 */
export function hasKeyword(text: string, keyword: string): boolean {
  const exact = normalize(keyword.trim().replace(/^#/, ""));
  if (!exact) return false;
  if (words(text).includes(exact)) return true;

  const kw = squeeze(exact);
  // Sem os @: citar @follower.arena1 não é pedir para entrar
  const tokens = words(text.replace(/@[\p{L}\p{N}._]+/gu, " ")).map(squeeze);
  if (squeeze(tokens.join("")) === kw) return true;
  return tokens.some(
    (w) => w === kw || (kw.length >= 5 && (w.includes(kw) || (w[0] === kw[0] && !NOT_TYPOS.has(w) && oneTypo(w, kw)))),
  );
}

/** Palavras que, sozinhas no comentário, mostram que a pessoa quer participar. */
const WANTS = new Set(
  "EU QUERO QUERIA PARTICIPAR PARTICIPO PARTICIPA ENTRAR ENTRO JOGAR".split(" "),
);
/** Palavras que podem acompanhar um pedido sem mudar o sentido. */
const FILLERS = new Set(
  (
    "SIM VOU TAMBEM TAMBM TB TBM TMB ME MIM COLOCA BOTA POE COMO FACO FAZ FAZER PRA PARA PRO QUE POSSO PODE DA DE DO " +
    "NA NO NESA NESE ESA ESE A O E AI AQUI LA HOJE AMANHA AGORA PROXIMA PROXIMO BATALHA PARTIDA MUITO MT POR FAVOR " +
    "PFV PF PLS OI OLA MANO AMIGO JOGO BORA"
  ).split(" "),
);

/**
 * O comentário é um pedido para participar? Vale a palavra-chave ou um comentário feito só de
 * "eu", "euuu", "eu quero", "quero participar", "como faço pra entrar"... Se houver qualquer outra
 * palavra ("eu acho que...", "não quero"), é conversa e não recebe direct.
 */
export function wantsToEnter(comment: string, keyword: string): boolean {
  if (hasKeyword(comment, keyword)) return true;
  const w = words(comment.replace(/@[\p{L}\p{N}._]+/gu, " ")).map(squeeze);
  return w.some((x) => WANTS.has(x)) && w.every((x) => WANTS.has(x) || FILLERS.has(x));
}

/** A pessoa pediu para sair? (mensagem só com "sair", com ou sem pontuação) */
export function isLeaveCommand(text: string): boolean {
  const w = words(text);
  return w.length === 1 && w[0] === "SAIR";
}
