"use client";

import { useActionState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { eraseParticipant, updateParticipantStatus, type ParticipantActionState } from "./actions";

/** Apagar dados (pedido LGPD): nome e foto somem de tudo; a pessoa nunca volta sozinha. */
export function EraseForm({ platform, followerId, username }: { platform: string; followerId: string; username: string }) {
  const [state, action, pending] = useActionState<ParticipantActionState, FormData>(eraseParticipant, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (
          !confirm(
            `Apagar os dados de @${username}?\n\nNome e foto somem do painel, do histórico e dos pódios, e a pessoa sai das partidas. Não dá para desfazer. Vídeos já publicados não mudam.`,
          )
        )
          e.preventDefault();
      }}
    >
      <input type="hidden" name="platform" value={platform} />
      <input type="hidden" name="followerId" value={followerId} />
      <button type="submit" disabled={pending} className="w-full text-xs text-ink-3 underline-offset-2 hover:text-rose-300 hover:underline">
        {pending ? "Apagando…" : "Apagar dados desta pessoa (pedido LGPD)"}
      </button>
      {state.error && <p className="mt-1 text-sm text-rose-300">{state.error}</p>}
      {state.ok && <p className="mt-1 text-sm text-emerald-300">{state.ok}</p>}
    </form>
  );
}

export function StatusForm({
  platform,
  followerId,
  excluded,
}: {
  platform: string;
  followerId: string;
  excluded: boolean;
}) {
  const [state, action, pending] = useActionState<ParticipantActionState, FormData>(updateParticipantStatus, {});

  return (
    <form
      action={action}
      className="space-y-3"
      onSubmit={(e) => {
        if (!excluded && !confirm("Excluir este participante das próximas partidas?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="platform" value={platform} />
      <input type="hidden" name="followerId" value={followerId} />
      <input type="hidden" name="action" value={excluded ? "restore" : "exclude"} />
      {!excluded && (
        <label className="block">
          <span className="mb-1.5 block text-xs text-ink-2">Motivo (opcional)</span>
          <input name="reason" maxLength={200} placeholder="Ex.: pediu para sair" className={inputClass} />
        </label>
      )}
      <button type="submit" disabled={pending} className={buttonClass(excluded ? "secondary" : "danger") + " w-full"}>
        {pending ? "Salvando…" : excluded ? "Reativar participante" : "Excluir das partidas"}
      </button>
      {state.error && <p className="text-sm text-rose-300">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-300">{state.ok}</p>}
    </form>
  );
}
