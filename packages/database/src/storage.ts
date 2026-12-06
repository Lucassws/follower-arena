export const AVATARS_BUCKET = "avatars";
export const VIDEOS_BUCKET = "videos";

/** URL pública da miniatura de avatar (bucket público). */
export function publicAvatarUrl(supabaseUrl: string, avatarPath: string): string {
  const base = supabaseUrl.replace(/\/+$/, "");
  const path = avatarPath.split("/").map(encodeURIComponent).join("/");
  return `${base}/storage/v1/object/public/${AVATARS_BUCKET}/${path}`;
}
