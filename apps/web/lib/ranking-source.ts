/** De onde a pessoa veio (só o nome do site, nunca o endereço completo). */
export function sourceOf(referrer: string, ownHost: string): string | null {
  if (!referrer) return "direto";
  let host: string;
  try {
    host = new URL(referrer).hostname.replace(/^www\./, "");
  } catch {
    return "direto";
  }
  if (host === ownHost) return null; // navegação dentro do próprio site
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(host)) return "facebook";
  if (/(^|\.)google\./.test(host)) return "google";
  if (/(^|\.)(t\.co|twitter\.com|x\.com)$/.test(host)) return "x";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(host)) return "whatsapp";
  return host.slice(0, 60);
}
