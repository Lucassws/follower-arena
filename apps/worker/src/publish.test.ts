import { describe, expect, it } from "vitest";
import { coverOffset, shouldPublish } from "./publish";

const now = new Date("2026-12-28T00:20:00Z"); // 27/12, 21:20 em São Paulo
const on = { auto_publish: true, timezone: "America/Sao_Paulo" };
const daily = { kind: "daily", status: "completed", match_date: "2026-12-27" } as const;

it("capa: o pódio, 0,3 s antes do fim do vídeo", () => {
  expect(coverOffset(58_600)).toBe(58_300);
  expect(coverOffset(null)).toBeUndefined();
});

describe("o que é postado no Instagram", () => {
  it("só a partida do dia pronta, com a opção ligada", () => {
    expect(shouldPublish(daily, on, now)).toBe(true);
    expect(shouldPublish(daily, { ...on, auto_publish: false }, now)).toBe(false);
    expect(shouldPublish({ ...daily, status: "rendering" }, on, now)).toBe(false);
  });

  it("teste e partida extra nunca", () => {
    expect(shouldPublish({ ...daily, kind: "test" }, on, now)).toBe(false);
    expect(shouldPublish({ ...daily, kind: "manual" }, on, now)).toBe(false);
  });

  it("a de ontem ainda vale (vídeo que atrasou); vídeo antigo refeito não", () => {
    expect(shouldPublish({ ...daily, match_date: "2026-12-26" }, on, now)).toBe(true);
    expect(shouldPublish({ ...daily, match_date: "2026-12-25" }, on, now)).toBe(false);
  });
});
