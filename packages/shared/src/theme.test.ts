import { describe, expect, it } from "vitest";
import { CURRENT_THEME, resolveTheme } from "./theme";

describe("tema visual", () => {
  it("'theme' liga o tema atual; o resto é o visual normal", () => {
    expect(resolveTheme("theme")).toBe(CURRENT_THEME);
    expect(resolveTheme("default")).toBe("default");
    expect(resolveTheme(undefined)).toBe("default");
    expect(resolveTheme("qualquer")).toBe("default");
  });
});
