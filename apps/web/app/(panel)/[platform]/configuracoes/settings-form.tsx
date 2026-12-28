"use client";

import type { ApplicationSettingsRow } from "@follower-arena/database";
import { renderTemplate, THEME_SCHEDULE, THEME_SETTINGS } from "@follower-arena/shared";
import { useActionState, useState } from "react";
import { buttonClass, Card, cn, inputClass } from "@/components/ui";
import { saveSettings, type SettingsState } from "./actions";

/** "2026-12-26" → "26/12" */
const shortDate = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-rose-300">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>
      )}
    </label>
  );
}

function Toggle({ name, defaultChecked, label, hint }: { name: string; defaultChecked: boolean; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl bg-white/[0.03] p-4">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-xs text-ink-3">{hint}</span>
      </span>
      <span className="relative mt-0.5 shrink-0">
        <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
        <span className="block h-6 w-11 rounded-full bg-white/10 transition peer-checked:bg-gradient-to-r peer-checked:from-brand-violet peer-checked:to-brand-blue peer-focus-visible:ring-2 peer-focus-visible:ring-violet-400" />
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function SettingsForm({
  platform,
  settings,
  activeCount,
}: {
  platform: string;
  settings: ApplicationSettingsRow;
  activeCount: number;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings.bind(null, platform), {});
  const [intro, setIntro] = useState(settings.intro_text);
  const [keyword, setKeyword] = useState(settings.entry_keyword);
  const [outro, setOutro] = useState(settings.outro_text);
  const [speed, setSpeed] = useState(String(settings.game_speed));
  const [volume, setVolume] = useState(String(settings.sound_volume));
  const fe = state.fieldErrors ?? {};
  const vars = {
    participantes: new Intl.NumberFormat("pt-BR").format(activeCount),
    palavra: keyword,
    horario: settings.match_time.slice(0, 5),
  };

  return (
    <form action={action} className="space-y-4">
      <Card>
        <h2 className="mb-4 text-sm font-semibold">Agendamento</h2>
        <div className="space-y-4">
          <Toggle
            name="automation_enabled"
            defaultChecked={settings.automation_enabled}
            label="Automação ligada"
            hint="Executa a partida e gera o vídeo todos os dias no horário abaixo"
          />
          {platform === "instagram" && (
            <Toggle
              name="auto_publish"
              defaultChecked={settings.auto_publish}
              label="Postar no Instagram sozinho"
              hint="Quando o vídeo da partida do dia fica pronto, ele sai como Reel com a legenda. Partida de teste nunca é postada. Precisa da permissão de publicar (veja “Postar Reels” na conexão acima)"
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Horário da partida" error={fe.match_time}>
              <input type="time" name="match_time" defaultValue={settings.match_time.slice(0, 5)} required className={inputClass} />
            </Field>
            <Field label="Fuso horário" error={fe.timezone} hint="Padrão: America/Sao_Paulo">
              <input name="timezone" defaultValue={settings.timezone} required className={inputClass} />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-sm font-semibold">Jogo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Máximo de participantes" error={fe.max_participants} hint="Até 1.000.000. Acima de 3.000 a batalha começa como uma nuvem de pontinhos e as fotos aparecem quando a arena esvazia. Se houver mais ativos, entra uma amostra sorteada">
            <input type="number" name="max_participants" min={2} max={1000000} defaultValue={settings.max_participants} className={inputClass} />
          </Field>
          <Field label="Quantidade de obstáculos" error={fe.obstacle_count}>
            <input type="number" name="obstacle_count" min={0} max={30} defaultValue={settings.obstacle_count} className={inputClass} />
          </Field>
          <Field label={`Velocidade do jogo: ${Number(speed).toFixed(2)}×`} error={fe.game_speed}>
            <input
              type="range"
              name="game_speed"
              min={0.25}
              max={3}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(e.target.value)}
              className="w-full accent-violet-500"
            />
          </Field>
          <Field
            label="Duração do vídeo (segundos)"
            error={fe.video_duration_seconds}
            hint="Entre 15 e 180. Pode passar alguns segundos: o campeão é sempre decidido dentro do jogo"
          >
            <input type="number" name="video_duration_seconds" min={15} max={180} defaultValue={settings.video_duration_seconds} className={inputClass} />
          </Field>
          <Field
            label="Tema visual"
            error={fe.visual_theme}
            hint={`Vale para tudo: vídeo, som, ranking público e painel. Normal = o visual de sempre. Tema = troca sozinho nas datas: ${THEME_SCHEDULE.map((t) => `${t.name} de ${shortDate(t.from)} a ${shortDate(t.to)}`).join("; ")}. Fora dessas datas, fica o visual normal`}
          >
            <select name="visual_theme" defaultValue={settings.visual_theme ?? "default"} className={inputClass}>
              {THEME_SETTINGS.map((t) => (
                <option key={t} value={t}>
                  {t === "theme" ? "Tema da época (automático por data)" : "Normal"}
                </option>
              ))}
            </select>
          </Field>
          {/* Os nomes só aparecem no pódio (desde a Arena 2.0); o campo continua salvo para não quebrar nada */}
          <input type="hidden" name="label_threshold" value={settings.label_threshold} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-sm font-semibold">Som</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Toggle name="sound_enabled" defaultChecked={settings.sound_enabled} label="Efeitos sonoros" hint="Colisões, eliminações e pódio" />
          <Field label={`Volume: ${volume}%`} error={fe.sound_volume}>
            <input
              type="range"
              name="sound_volume"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => setVolume(e.target.value)}
              className="w-full accent-violet-500"
            />
          </Field>
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 text-sm font-semibold">Inscrição pelo Instagram</h2>
        <p className="mb-4 text-xs text-ink-3">
          Variáveis disponíveis: <code>{"{palavra}"}</code> <code>{"{horario}"}</code> <code>{"{perfil}"}</code>. Os directs
          são enviados pela API oficial; quem manda <strong>SAIR</strong> sai da arena e não volta sozinho.
        </p>
        <div className="space-y-4">
          <Field label="Palavra-chave do comentário" error={fe.entry_keyword} hint="Quem comentar esta palavra recebe o direct. Também valem variações (arenaaa, areena) e pedidos como “eu” ou “quero participar”">
            <input name="entry_keyword" value={keyword} onChange={(e) => setKeyword(e.target.value)} className={cn(inputClass, "sm:w-60")} />
          </Field>
          <Field
            label="Direct automático (resposta ao comentário)"
            error={fe.entry_dm_text}
            hint="Peça para a pessoa responder: é a resposta dela que libera foto, nome e a conferência de quem segue"
          >
            <textarea name="entry_dm_text" rows={2} defaultValue={settings.entry_dm_text} className={inputClass} />
          </Field>
          <Field label="Mensagem de confirmação" error={fe.entry_confirmed_text}>
            <textarea name="entry_confirmed_text" rows={2} defaultValue={settings.entry_confirmed_text} className={inputClass} />
          </Field>
          <Field label="Quando a pessoa ainda não segue o perfil" error={fe.entry_not_following_text}>
            <textarea name="entry_not_following_text" rows={2} defaultValue={settings.entry_not_following_text} className={inputClass} />
          </Field>
        </div>
      </Card>

      <Card>
        <h2 className="mb-4 text-sm font-semibold">Textos do vídeo</h2>
        <div className="grid gap-4 lg:grid-cols-[1fr_220px]">
          <div className="space-y-4">
            <Field label="Introdução" error={fe.intro_text}>
              <input name="intro_text" value={intro} onChange={(e) => setIntro(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Campeão" error={fe.champion_text}>
              <input name="champion_text" defaultValue={settings.champion_text} className={inputClass} />
            </Field>
            <Field label="Encerramento (chamada para participar)" error={fe.outro_text}>
              <textarea name="outro_text" rows={2} value={outro} onChange={(e) => setOutro(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <div aria-label="Prévia" className="mx-auto flex aspect-[9/16] w-full max-w-[220px] flex-col justify-between rounded-2xl bg-gradient-to-b from-violet-950 via-page to-blue-950 p-4 text-center ring-1 ring-white/10">
            <p className="text-[10px] uppercase tracking-widest text-violet-300">Prévia</p>
            <p className="text-base font-black leading-tight">{renderTemplate(intro, vars)}</p>
            <div className="mx-auto size-20 rounded-full border-2 border-dashed border-white/20" />
            <p className="text-xs text-ink-2">{renderTemplate(outro, vars)}</p>
          </div>
        </div>
      </Card>

      <div className="sticky bottom-4 z-10 flex items-center justify-end gap-3 rounded-2xl border border-line bg-surface/95 p-3 backdrop-blur">
        {state.error && <p className="mr-auto text-sm text-rose-300">{state.error}</p>}
        {state.ok && !pending && <p className="mr-auto text-sm text-emerald-300">Configurações salvas.</p>}
        <button type="submit" disabled={pending} className={buttonClass("primary")}>
          {pending ? "Salvando…" : "Salvar configurações"}
        </button>
      </div>
    </form>
  );
}
