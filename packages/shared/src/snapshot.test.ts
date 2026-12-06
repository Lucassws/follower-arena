import { describe, expect, it } from "vitest";
import { diffSnapshots, validateCapture } from "./snapshot";

const e = (id: string, username = id) => ({ platformUserId: id, username });
const names = (list: Array<{ username: string }>) => list.map((x) => x.username).sort();

describe("diffSnapshots", () => {
  it("detecta quem ficou, entrou e saiu (exemplo da especificação)", () => {
    const day1 = [e("1", "lucas"), e("2", "ana"), e("3", "pedro"), e("4", "maria")];
    const day2 = [e("1", "lucas"), e("2", "ana"), e("5", "carlos"), e("6", "fernanda")];

    const diff = diffSnapshots(day1, day2, { isComplete: true });

    expect(names(diff.stayed)).toEqual(["ana", "lucas"]);
    expect(names(diff.joined)).toEqual(["carlos", "fernanda"]);
    expect(names(diff.left)).toEqual(["maria", "pedro"]);
    expect(diff.removalsSuppressed).toBe(false);
  });

  it("captura incompleta nunca remove ninguém", () => {
    const diff = diffSnapshots([e("1"), e("2")], [e("1")], { isComplete: false });
    expect(diff.left).toEqual([]);
    expect(diff.removalsSuppressed).toBe(true);
  });

  it("usa o ID como chave: troca de username não é saída + entrada", () => {
    const diff = diffSnapshots([e("42", "joao")], [e("42", "joao.silva")], { isComplete: true });
    expect(diff.joined).toEqual([]);
    expect(diff.left).toEqual([]);
    expect(diff.renamed).toEqual([{ platformUserId: "42", from: "joao", to: "joao.silva" }]);
  });

  it("ignora duplicatas dentro da mesma captura", () => {
    const diff = diffSnapshots([], [e("1"), e("1"), e("2")], { isComplete: true });
    expect(diff.joined).toHaveLength(2);
  });
});

describe("validateCapture", () => {
  it("aceita variação normal", () => {
    expect(validateCapture(1000, 980).ok).toBe(true);
  });
  it("rejeita queda brusca (captura provavelmente quebrada)", () => {
    const result = validateCapture(1000, 300);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("70%");
  });
  it("rejeita captura vazia", () => {
    expect(validateCapture(10, 0).ok).toBe(false);
  });
});
