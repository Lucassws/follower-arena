import { describe, expect, it } from "vitest";
import { localDate, matchInstant, nextMatchAt, parseMatchTime } from "./schedule";
import { arenaSettingsSchema, renderTemplate } from "./settings";
import { createRng } from "./random";

describe("agenda (America/Sao_Paulo)", () => {
  it("converte horário local em instante UTC", () => {
    // São Paulo é UTC-3
    expect(matchInstant("2026-12-05", "20:00").toISOString()).toBe("2026-12-05T23:00:00.000Z");
  });

  it("calcula a data local corretamente perto da meia-noite UTC", () => {
    // 02:00 UTC do dia 6 ainda é dia 5 em São Paulo
    expect(localDate(new Date("2026-12-06T02:00:00Z"))).toBe("2026-12-05");
  });

  it("próxima partida é hoje se o horário ainda não passou", () => {
    const next = nextMatchAt(new Date("2026-12-05T15:00:00Z"), "20:00");
    expect(next.date).toBe("2026-12-05");
  });

  it("próxima partida é amanhã se o horário já passou", () => {
    const next = nextMatchAt(new Date("2026-12-05T23:30:00Z"), "20:00");
    expect(next.date).toBe("2026-12-06");
    expect(next.at.toISOString()).toBe("2026-12-06T23:00:00.000Z");
  });

  it("pula o dia que já teve partida", () => {
    const next = nextMatchAt(new Date("2026-12-05T15:00:00Z"), "20:00", {
      datesAlreadyPlayed: new Set(["2026-12-05"]),
    });
    expect(next.date).toBe("2026-12-06");
  });

  it("rejeita horários inválidos", () => {
    expect(() => parseMatchTime("25:00")).toThrow();
    expect(parseMatchTime("08:30:00")).toEqual([8, 30]);
  });
});

describe("configurações", () => {
  const valid = {
    automation_enabled: true,
    match_time: "20:00",
    timezone: "America/Sao_Paulo",
    max_participants: "5000",
    game_speed: "1.5",
    obstacle_count: "6",
    sound_enabled: true,
    sound_volume: "70",
    video_duration_seconds: "60",
    label_threshold: "250",
    entry_keyword: "ARENA",
    intro_text: "HOJE: {participantes} NA ARENA!",
    champion_text: "PARABÉNS!",
    outro_text: "Comente {palavra}",
    entry_dm_text: "Responda para entrar",
    entry_confirmed_text: "Confirmado",
    entry_not_following_text: "Siga",
  };

  it("aceita e converte valores do formulário", () => {
    const parsed = arenaSettingsSchema.parse(valid);
    expect(parsed.max_participants).toBe(5000);
    expect(parsed.game_speed).toBe(1.5);
  });

  it("rejeita palavra-chave com espaço e fuso inválido", () => {
    expect(arenaSettingsSchema.safeParse({ ...valid, entry_keyword: "EU QUERO" }).success).toBe(false);
    expect(arenaSettingsSchema.safeParse({ ...valid, timezone: "Marte/Base" }).success).toBe(false);
  });

  it("preenche variáveis nos textos", () => {
    expect(renderTemplate("HOJE: {participantes} — comente {palavra} {x}", { participantes: "2.450", palavra: "ARENA" }))
      .toBe("HOJE: 2.450 — comente ARENA {x}");
  });
});

describe("rng determinístico", () => {
  it("mesma seed → mesma sequência", () => {
    const a = createRng(123);
    const b = createRng(123);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(createRng(124)()).not.toBe(createRng(123)());
  });
});
