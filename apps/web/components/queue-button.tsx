"use client";

import { useActionState, useEffect, useState } from "react";
import type { QueueActionState } from "@/app/(panel)/automation-actions";
import { buttonClass, cn } from "./ui";

/** Botão que chama uma server action da fila e mostra o resultado logo abaixo. */
export function QueueButton({
  action,
  label,
  pendingLabel,
  confirmText,
  variant = "secondary",
  className,
}: {
  action: (prev: QueueActionState) => Promise<QueueActionState>;
  label: string;
  pendingLabel: string;
  confirmText?: string;
  variant?: "primary" | "secondary";
  className?: string;
}) {
  const [state, run, pending] = useActionState(action, {});
  // A mensagem de sucesso some sozinha: o andamento continua na lista de tarefas da página
  const [dismissed, setDismissed] = useState<QueueActionState | null>(null);
  useEffect(() => {
    if (!state.ok) return;
    const t = setTimeout(() => setDismissed(state), 6000);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
      className={className}
    >
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonClass(variant), "w-full sm:w-auto")}
      >
        {pending ? pendingLabel : label}
      </button>
      {state.error && (
        <p className="mt-2 text-xs text-rose-300">{state.error}</p>
      )}
      {state.ok && !pending && dismissed !== state && (
        <p className="mt-2 text-xs text-emerald-300">{state.ok}</p>
      )}
    </form>
  );
}
