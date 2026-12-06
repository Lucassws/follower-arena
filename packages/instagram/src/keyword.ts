/** Maiúsculas e sem acento: "Arêna" → "ARENA". */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}+/gu, "").toUpperCase();
}

const words = (text: string) => normalize(text).split(/[^\p{L}\p{N}_-]+/u).filter(Boolean);

/** O texto tem a palavra-chave como palavra inteira? ("quero #arena!" sim; "arenas" não) */
export function hasKeyword(text: string, keyword: string): boolean {
  const kw = normalize(keyword.trim().replace(/^#/, ""));
  return kw.length > 0 && words(text).includes(kw);
}

/** A pessoa pediu para sair? (mensagem só com "sair", com ou sem pontuação) */
export function isLeaveCommand(text: string): boolean {
  const w = words(text);
  return w.length === 1 && w[0] === "SAIR";
}
