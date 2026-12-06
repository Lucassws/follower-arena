export const PLATFORM_IDS = ["instagram", "tiktok"] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export interface PlatformInfo {
  id: PlatformId;
  label: string;
  /** Arena disponível no painel e nas automações. */
  enabled: boolean;
}

export const PLATFORMS: Record<PlatformId, PlatformInfo> = {
  instagram: { id: "instagram", label: "Instagram", enabled: true },
  tiktok: { id: "tiktok", label: "TikTok", enabled: false },
};

export function isPlatformId(value: string): value is PlatformId {
  return (PLATFORM_IDS as readonly string[]).includes(value);
}

export function enabledPlatforms(): PlatformInfo[] {
  return PLATFORM_IDS.map((id) => PLATFORMS[id]).filter((p) => p.enabled);
}
