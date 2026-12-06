import { hashString } from "./random";

/** Cores do avatar gerado (quem ainda não tem foto). Mesma pessoa → mesmas cores, sempre. */
export function avatarGradient(key: string): { from: string; to: string } {
  const h = hashString(key);
  const hue = h % 360;
  const shift = 30 + ((h >>> 9) % 60);
  return {
    from: `hsl(${hue} 75% 58%)`,
    to: `hsl(${(hue + shift) % 360} 70% 42%)`,
  };
}

export function avatarInitial(username: string): string {
  const clean = username.replace(/^@/, "").replace(/[^\p{L}\p{N}]/gu, "");
  return (clean[0] ?? "?").toUpperCase();
}
