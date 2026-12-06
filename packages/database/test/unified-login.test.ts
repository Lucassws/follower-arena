/** Login unificado da Meta: o token pode não ter validade (configuração "Nunca"). */
import { describe, expect, it } from "vitest";
import { createTestDb } from "./pglite";

describe("instagram_credentials com login unificado", () => {
  it("aceita token sem data de vencimento", async () => {
    const db = await createTestDb();
    const { rows } = await db.query<{ id: string }>("select id from social_accounts where platform = 'instagram'");
    await db.query(
      "insert into instagram_credentials (social_account_id, ig_user_id, username, access_token) values ($1, '17841', 'arena', 'SUAT')",
      [rows[0]!.id],
    );
    const { rows: saved } = await db.query<{ expires_at: string | null }>("select expires_at from instagram_credentials");
    expect(saved[0]!.expires_at).toBeNull();
  });
});
