import { describe, expect, it } from "vitest";
import type { ServiceClient } from "@follower-arena/database/server";
import { findMissedComments } from "./recover";

type Row = Record<string, unknown>;

/** Banco falso: só aplica os filtros que a busca usa. */
function fakeDb(tables: { events: Row[]; entry_requests?: Row[]; followers?: Row[] }) {
  const from = (table: string) => {
    let rows: Row[] =
      table === "instagram_events" ? tables.events
      : table === "entry_requests" ? (tables.entry_requests ?? [])
      : table === "followers" ? (tables.followers ?? [])
      : [{ social_account_id: "A", entry_keyword: "ARENA" }];
    const q = {
      select: () => q,
      order: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
      range: (a: number, b: number) => ((rows = rows.slice(a, b + 1)), q),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok),
    };
    return q;
  };
  return { from } as unknown as ServiceClient;
}

const NOW = Date.parse("2026-12-24T12:00:00Z");
const ev = (id: string, sender: string, text: string, extra: Row = {}): Row => ({
  id, social_account_id: "A", sender_id: sender, kind: "comment", status: "ignored",
  received_at: "2026-12-23T12:00:00.000Z", payload: { username: sender, text }, ...extra,
});
const ids = async (t: Parameters<typeof fakeDb>[0]) => (await findMissedComments(fakeDb(t), NOW)).map((c) => c.id);

describe("comentários que ficaram sem direct", () => {
  it("acha as variações, uma vez por pessoa, e deixa conversa de fora", async () => {
    expect(await ids({ events: [ev("1", "ana", "arenaaaa"), ev("2", "ana", "euuu"), ev("3", "bia", "lindo"), ev("4", "caio", "Eu")] })).toEqual(["4", "1"]);
  });

  it("pula antigos (Meta recusa), já tratados e quem já tem inscrição ou participa", async () => {
    expect(
      await ids({
        events: [
          ev("1", "ana", "eu", { received_at: "2026-12-16T12:00:00.000Z" }),
          ev("2", "bia", "eu", { status: "done" }),
          ev("3", "caio", "eu"),
          ev("4", "duda", "eu"),
          ev("5", "eva", "eu"),
        ],
        entry_requests: [{ social_account_id: "A", platform_user_id: "caio" }],
        followers: [{ social_account_id: "A", platform_user_id: "duda" }],
      }),
    ).toEqual(["5"]);
  });

  it("lê além da primeira página de 1000", async () => {
    const events = Array.from({ length: 1000 }, (_, i) => ev(`x${i}`, `u${i}`, "top"));
    expect(await ids({ events: [...events, ev("fim", "zeca", "areena")] })).toEqual(["fim"]);
  });
});
