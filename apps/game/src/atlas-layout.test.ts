import { describe, expect, it } from "vitest";
import { ATLAS_SIZE, atlasCellSize } from "./atlas-layout";

describe("atlas das fotos", () => {
  it.each([1, 300, 4096, 4097, 7225, 16384, 16385, 20000])("%i participantes cabem na textura", (n) => {
    const cell = atlasCellSize(n);
    const perRow = Math.floor(ATLAS_SIZE / cell);
    expect(perRow * perRow).toBeGreaterThanOrEqual(n);
    expect(Math.ceil(n / perRow) * cell).toBeLessThanOrEqual(ATLAS_SIZE);
  });

  it("usa a maior célula possível", () => {
    expect(atlasCellSize(4096)).toBe(64);
    expect(atlasCellSize(20000)).toBe(28);
  });
});