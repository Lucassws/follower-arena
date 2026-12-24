import type { ApplicationSettingsRow } from "@follower-arena/database";
import { fakePeople } from "@follower-arena/shared";
import { prepareRoster, simulateMatch } from "@follower-arena/game-engine";
import { describe, expect, it } from "vitest";
import { matchSettingsFrom, readMatchSettings, standingsPayload, VIDEO_OVERHEAD_SECONDS, videoPath } from "./config";

const settings = (over: Partial<ApplicationSettingsRow> = {}) =>
  ({
    game_speed: 1.25,
    obstacle_count: 8,
    video_duration_seconds: 60,
    max_participants: 3000,
    label_threshold: 250,
    sound_enabled: true,
    sound_volume: 70,
    entry_keyword: "ARENA",
    intro_text: "intro",
    champion_text: "campeão",
    outro_text: "fim {palavra}",
    ...over,
  }) as ApplicationSettingsRow;

describe("configuração da partida", () => {
  it("desconta introdução e pódio da duração do vídeo", () => {
    expect(matchSettingsFrom(settings()).battleSeconds).toBe(60 - VIDEO_OVERHEAD_SECONDS);
    expect(matchSettingsFrom(settings({ video_duration_seconds: 15 })).battleSeconds).toBe(15);
  });

  it("o snapshot salvo volta igual, e snapshot antigo/vazio usa padrões seguros", () => {
    const s = matchSettingsFrom(settings());
    expect(readMatchSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(readMatchSettings({})).toMatchObject({ speed: 1, obstacleCount: 6, labelThreshold: 250, sound: true });
  });

  it("tema: vale o tema do dia da partida e fica guardado no snapshot", () => {
    expect(matchSettingsFrom(settings({ visual_theme: "theme" }), "2026-12-25").theme).toBe("christmas");
    expect(matchSettingsFrom(settings({ visual_theme: "theme" }), "2027-01-03").theme).toBe("default");
    expect(matchSettingsFrom(settings({ visual_theme: "default" })).theme).toBe("default");
    expect(readMatchSettings(JSON.parse(JSON.stringify(matchSettingsFrom(settings({ visual_theme: "theme" }), "2026-12-31")))).theme).toBe("newyear");
    expect(readMatchSettings({}).theme).toBe("default");
  });

  it("classificação no formato do banco: uma linha por participante, campeão sem eliminação", () => {
    const roster = prepareRoster(fakePeople(30, 3).map((p) => ({ id: p.platform_user_id, username: p.username })), 3);
    const rows = standingsPayload(simulateMatch(roster, { seed: 3, battleSeconds: 15 }));
    expect(rows).toHaveLength(30);
    expect(new Set(rows.map((r) => r.position)).size).toBe(30);
    const champion = rows.find((r) => r.position === 1)!;
    expect(champion).toMatchObject({ order: null, tick: null, cause: null });
  });

  it("caminho do vídeo no Storage", () => {
    expect(videoPath("instagram", "2026-12-05", "abc")).toBe("instagram/2026-12-05/abc.mp4");
  });
});
