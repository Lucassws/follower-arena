import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { datan2, dcos, dexp, dlog, dpow, dsin } from "./dmath";

describe("matemática determinística", () => {
  it("é precisa o bastante", () => {
    for (let x = -50; x <= 50; x += 0.137) {
      expect(Math.abs(dsin(x) - Math.sin(x))).toBeLessThan(1e-10);
      expect(Math.abs(dcos(x) - Math.cos(x))).toBeLessThan(1e-10);
    }
    for (let y = -3; y <= 3; y += 0.31) {
      for (let x = -3; x <= 3; x += 0.29) {
        expect(Math.abs(datan2(y, x) - Math.atan2(y, x))).toBeLessThan(1e-10);
      }
    }
    for (const v of [1e-6, 0.3, 1, 2.5, 3, 10, 1666.7, 1e6]) {
      expect(Math.abs(dlog(v) - Math.log(v))).toBeLessThan(1e-10);
    }
    for (const v of [-20, -1, 0, 0.5, 3, 30]) {
      expect(Math.abs(dexp(v) / Math.exp(v) - 1)).toBeLessThan(1e-11);
    }
    expect(Math.abs(dpow(1666.67, 0.37) / Math.pow(1666.67, 0.37) - 1)).toBeLessThan(1e-11);
  });

  it("o motor não usa funções de Math com resultado dependente da plataforma", () => {
    const dir = fileURLToPath(new URL(".", import.meta.url));
    const forbidden = /Math\.(sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|exp|expm1|log|log2|log10|log1p|pow|hypot|cbrt|random)\b/;
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "dmath.ts")
      .filter((f) => forbidden.test(readFileSync(join(dir, f), "utf8")));
    expect(offenders).toEqual([]);
  });
});
