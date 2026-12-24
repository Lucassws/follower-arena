import { describe, expect, it } from "vitest";
import { parseTheme, resolveTheme } from "./theme";

describe("tema visual", () => {
  it.each([
    ["2026-12-25", "christmas"],
    ["2026-12-26", "newyear"],
    ["2026-12-31", "newyear"],
    ["2027-01-02", "newyear"],
    ["2027-01-03", "default"],
    ["2027-12-25", "default"],
  ])("'theme' em %s → %s", (date, theme) => {
    expect(resolveTheme("theme", date)).toBe(theme);
  });

  it("sem o tema ligado, sempre o visual normal", () => {
    for (const s of ["default", undefined, null, "qualquer"]) expect(resolveTheme(s, "2026-12-31")).toBe("default");
  });

  it("nome desconhecido (tema que saiu do código) → normal", () => {
    expect(parseTheme("newyear")).toBe("newyear");
    expect(parseTheme("carnaval")).toBe("default");
    expect(parseTheme(undefined)).toBe("default");
  });
});
