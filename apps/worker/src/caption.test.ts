import { describe, expect, it } from "vitest";
import { buildCaption } from "./caption";

describe("legenda do post", () => {
  it("traz data, pódio, como entrar e horário", () => {
    const text = buildCaption({
      date: "2026-12-06",
      participants: 1234,
      podium: [
        { position: 2, username: "bia" },
        { position: 1, username: "ana" },
        { position: 3, username: "caio" },
      ],
      handle: "@follower.arena1",
      keyword: "arena",
      matchTime: "21:00:00",
    });
    expect(text).toContain("ARENA DE 06/12/2026");
    expect(text).toContain("1.234 seguidores");
    expect(text).toMatch(/Campeão: @ana\n🥈 2º lugar: @bia\n🥉 3º lugar: @caio/);
    expect(text).toContain("Siga @follower.arena1");
    expect(text).toContain("Comente ARENA");
    expect(text).toContain("todo dia às 21h!");
    expect(text.length).toBeLessThan(2200); // limite do Instagram
    expect(text.match(/#\w+/g)?.length).toBeLessThanOrEqual(5); // o Instagram só aceita 5 hashtags
  });

  it("funciona com menos de 3 no pódio e horário quebrado", () => {
    const text = buildCaption({ date: "2026-12-06", participants: 2, podium: [{ position: 1, username: "ana" }], handle: "x", keyword: "ARENA", matchTime: "20:30:00" });
    expect(text).not.toContain("2º lugar");
    expect(text).toContain("às 20h30");
  });
});
