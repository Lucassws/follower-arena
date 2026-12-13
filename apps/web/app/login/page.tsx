import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { Themed } from "@/components/themed";
import { Card } from "@/components/ui";
import { publicEnv } from "@/lib/env";
import { getVisualTheme } from "@/lib/visual-theme";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; erro?: string }>;
}) {
  const { next = "/", erro } = await searchParams;
  const { configured } = publicEnv();
  const theme = configured ? await getVisualTheme() : "default";

  return (
    <Themed theme={theme}>
      <main className="grid min-h-dvh place-items-center px-4">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center">
            <Logo christmas={theme === "christmas"} />
          </div>
          <Card className="p-6">
            <h1 className="text-lg font-semibold">Painel administrativo</h1>
            <p className="mb-6 mt-1 text-sm text-ink-2">
              Entre com sua conta de administrador.
            </p>
            {configured ? (
              <LoginForm
                next={next}
                initialError={
                  erro === "sem-acesso"
                    ? "Esta conta não tem acesso ao painel."
                    : undefined
                }
              />
            ) : (
              <div className="rounded-xl bg-amber-500/10 p-4 text-sm text-amber-200">
                <p className="font-medium">Supabase ainda não configurado</p>
                <p className="mt-1 text-amber-200/80">
                  Preencha o arquivo <code>.env</code> na raiz do projeto (veja{" "}
                  <code>.env.example</code>) e reinicie o servidor.
                </p>
              </div>
            )}
          </Card>
        </div>
      </main>
    </Themed>
  );
}
