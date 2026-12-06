import { describe, expect, it } from "vitest";
import { dueDailyMatch } from "./scheduler";

const s = { automation_enabled: true, match_time: "20:00", timezone: "America/Sao_Paulo" };
// São Paulo = UTC-3: 20:00 local = 23:00 UTC
const at = (iso: string) => new Date(iso);

describe("agenda da partida diária", () => {
  it("antes do horário: nada", () => {
    expect(dueDailyMatch(at("2026-12-05T22:59:00Z"), s)).toBeNull();
  });

  it("no horário e logo depois: a partida de hoje", () => {
    expect(dueDailyMatch(at("2026-12-05T23:00:00Z"), s)).toBe("2026-12-05");
    expect(dueDailyMatch(at("2026-12-06T01:30:00Z"), s)).toBe("2026-12-05"); // 22:30 local
  });

  it("PC ligado de manhã depois de ficar desligado à noite: ainda roda a de ontem (até 12 h)", () => {
    expect(dueDailyMatch(at("2026-12-06T10:00:00Z"), s)).toBe("2026-12-05"); // 07:00 local
    expect(dueDailyMatch(at("2026-12-06T11:01:00Z"), s)).toBeNull(); // 08:01 local: passou do prazo
  });

  it("automação desligada: nunca", () => {
    expect(dueDailyMatch(at("2026-12-05T23:00:00Z"), { ...s, automation_enabled: false })).toBeNull();
  });

  it("respeita o fuso configurado", () => {
    const lisboa = { ...s, timezone: "Europe/Lisbon" }; // UTC+0 em dezembro
    expect(dueDailyMatch(at("2026-12-05T20:00:00Z"), lisboa)).toBe("2026-12-05");
    expect(dueDailyMatch(at("2026-12-05T20:00:00Z"), s)).toBeNull();
  });

  it("horário de madrugada: a partida pertence à data local certa", () => {
    const madrugada = { ...s, match_time: "00:30" };
    expect(dueDailyMatch(at("2026-12-06T03:31:00Z"), madrugada)).toBe("2026-12-06"); // 00:31 local do dia 6
  });
});
