import type { SocialAccountRow } from "@follower-arena/database";
import { instagramConfig } from "@follower-arena/instagram";
import { differenceInCalendarDays } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";
import { QueueButton } from "@/components/queue-button";
import { Badge, buttonClass, Card } from "@/components/ui";
import { formatDateTime, nf, type Tone } from "@/lib/format";
import { disconnectInstagram } from "./instagram-actions";

const STATUS: Record<SocialAccountRow["connection_status"], { label: string; tone: Tone }> = {
  connected: { label: "Conectado", tone: "good" },
  not_connected: { label: "Não conectado", tone: "neutral" },
  expired: { label: "Acesso expirado", tone: "bad" },
  error: { label: "Com erro", tone: "bad" },
};

const FEEDBACK: Record<string, { text: string; good: boolean }> = {
  conectado: { text: "Instagram conectado! Comentários e mensagens já estão chegando.", good: true },
  erro: { text: "Não foi possível conectar.", good: false },
  "sem-config": { text: "Faltam as chaves do app da Meta no .env (veja abaixo).", good: false },
};

export async function InstagramCard({
  supabase,
  account,
  timezone,
  feedback,
  reason,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>;
  account: SocialAccountRow;
  timezone: string;
  feedback?: string;
  reason?: string;
}) {
  const { config, missing } = instagramConfig();
  const status = STATUS[account.connection_status];
  const daysLeft = account.token_expires_at ? differenceInCalendarDays(new Date(account.token_expires_at), new Date()) : null;
  const panelUrl = config?.panelUrl ?? process.env.PANEL_URL?.replace(/\/+$/, "") ?? "https://SEU-PAINEL";
  const webhookUrl = `${panelUrl}/api/instagram/webhook`;
  const callbackUrl = `${panelUrl}/api/instagram/callback`;

  const [{ data: last }, { count: pending }, { count: failed }] = await Promise.all([
    supabase
      .from("instagram_events")
      .select("received_at")
      .eq("social_account_id", account.id)
      .order("received_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("instagram_events")
      .select("*", { count: "exact", head: true })
      .eq("social_account_id", account.id)
      .in("status", ["pending", "processing"]),
    supabase
      .from("instagram_events")
      .select("*", { count: "exact", head: true })
      .eq("social_account_id", account.id)
      .eq("status", "failed"),
  ]);
  const fb = feedback ? FEEDBACK[feedback] : undefined;
  const connected = account.connection_status === "connected";

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Conexão com o Instagram</h2>
          <p className="mt-0.5 text-xs text-ink-3">Login oficial da Meta. A senha nunca passa pelo painel.</p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      {fb && (
        <div className={`mb-4 rounded-xl p-3 text-sm ${fb.good ? "bg-emerald-500/10 text-emerald-200" : "bg-rose-500/10 text-rose-200"}`}>
          {fb.text}
          {reason && !fb.good && <span className="mt-1 block text-xs opacity-80">{reason}</span>}
        </div>
      )}

      {missing.length > 0 ? (
        <div className="rounded-xl bg-amber-500/10 p-4 text-sm text-amber-200">
          <p className="font-medium">Falta configurar o app da Meta</p>
          <p className="mt-1 text-amber-200/80">
            Preencha no <code>.env</code> e nas variáveis da Vercel:{" "}
            {missing.map((m) => <code key={m} className="mr-1">{m}</code>)}e publique de novo (Redeploy). O passo a passo
            está em <code>docs/instagram-meta.md</code>.
          </p>
        </div>
      ) : (
        <>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Conta</dt>
              <dd className="truncate">{connected || account.external_account_id ? `@${account.handle}` : "—"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Acesso vale até</dt>
              <dd className="tabular">
                {account.token_expires_at ? formatDateTime(account.token_expires_at, timezone) : connected ? "Não vence" : "—"}
                {daysLeft !== null && daysLeft >= 0 && <span className="text-ink-3"> ({daysLeft} dias)</span>}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Postar Reels</dt>
              <dd className={connected && account.can_publish === false ? "text-amber-200" : ""}>
                {!connected ? "—" : account.can_publish ? "Liberado" : account.can_publish === false ? "Falta a permissão" : "Reconecte para conferir"}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Último evento recebido</dt>
              <dd className="tabular">{formatDateTime(last?.received_at, timezone)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Na fila / com falha</dt>
              <dd className="tabular">
                {nf.format(pending ?? 0)} / <span className={failed ? "text-rose-300" : ""}>{nf.format(failed ?? 0)}</span>
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap items-start gap-2">
            {/* Link comum (não <Link>): a rota redireciona para o login da Meta (facebook.com) */}
            <a href="/api/instagram/connect" className={buttonClass(connected ? "secondary" : "primary")}>
              {connected ? "Reconectar" : "Conectar Instagram"}
            </a>
            {(connected || account.connection_status === "expired") && (
              <QueueButton
                action={disconnectInstagram}
                label="Desconectar"
                pendingLabel="Desconectando…"
                confirmText="Desconectar o Instagram? As inscrições param de funcionar até conectar de novo."
              />
            )}
          </div>

          <details className="mt-4 rounded-xl bg-white/[0.03] p-3 text-xs text-ink-2">
            <summary className="cursor-pointer text-ink">Dados para o painel da Meta</summary>
            <div className="mt-2 space-y-1.5">
              <p>
                URL de redirecionamento (na configuração do login unificado):{" "}
                <code className="select-all break-all text-ink">{callbackUrl}</code>
              </p>
              <p>
                URL de callback: <code className="select-all break-all text-ink">{webhookUrl}</code>
              </p>
              <p>
                Token de verificação: o valor de <code>INSTAGRAM_WEBHOOK_VERIFY_TOKEN</code> do seu <code>.env</code>
              </p>
              <p>
                Campos: <code>comments</code> e <code>messages</code>. Política de privacidade:{" "}
                <code className="select-all break-all text-ink">{webhookUrl.replace("/api/instagram/webhook", "/privacidade")}</code>
              </p>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}
