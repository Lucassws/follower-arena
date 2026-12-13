import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { Themed } from "@/components/themed";
import { getVisualTheme } from "@/lib/visual-theme";

/** Páginas públicas do ranking: abertas a qualquer pessoa, sem login. */
export const metadata: Metadata = {
  title: { default: "Ranking da Arena", template: "%s · Ranking da Arena" },
  description:
    "Veja quem venceu a batalha de hoje, a classificação completa e o histórico das partidas da Arena.",
  robots: { index: true, follow: true },
};

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = await getVisualTheme();
  const handle = process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE?.replace(/^@/, "");
  return (
    <Themed theme={theme}>
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4">
        <header className="flex items-center justify-between gap-3 py-5">
          <Link href="/ranking" aria-label="Ranking da Arena">
            <Logo christmas={theme === "christmas"} />
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <Link
              href="/ranking"
              className="rounded-lg px-3 py-1.5 text-ink-2 hover:bg-white/5 hover:text-ink"
            >
              Ranking
            </Link>
            <Link
              href="/ranking/historico"
              className="rounded-lg px-3 py-1.5 text-ink-2 hover:bg-white/5 hover:text-ink"
            >
              Histórico
            </Link>
          </nav>
        </header>
        <main className="flex-1 pb-10">{children}</main>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-5 text-xs text-ink-3">
          <span>
            {handle ? (
              <>
                Arena do{" "}
                <a
                  href={`https://www.instagram.com/${handle}/`}
                  className="text-ink-2 hover:text-ink"
                  target="_blank"
                  rel="noreferrer"
                >
                  @{handle}
                </a>
              </>
            ) : (
              "Follower Arena"
            )}
          </span>
          <Link href="/privacidade" className="hover:text-ink-2">
            Privacidade
          </Link>
        </footer>
      </div>
    </Themed>
  );
}
