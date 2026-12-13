import { LogOut } from "lucide-react";
import { Logo } from "@/components/logo";
import { Nav } from "@/components/nav";
import { Themed } from "@/components/themed";
import { requireAdmin } from "@/lib/auth";
import { getVisualTheme } from "@/lib/visual-theme";
import { signOut } from "../login/actions";

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireAdmin();
  const theme = await getVisualTheme();
  const christmas = theme === "christmas";

  const signOutButton = (
    <form action={signOut}>
      <button
        type="submit"
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-ink-2 transition hover:bg-white/5 hover:text-ink"
      >
        <LogOut className="size-3.5" aria-hidden /> Sair
      </button>
    </form>
  );

  return (
    <Themed theme={theme}>
      <div className="mx-auto flex min-h-dvh max-w-[1400px]">
        {/* Desktop: barra lateral */}
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line px-4 py-6 lg:flex">
          <div className="mb-8 px-2">
            <Logo christmas={christmas} />
          </div>
          <Nav orientation="vertical" />
          <div className="mt-auto border-t border-line pt-4">
            <p className="truncate px-2 text-xs text-ink-3" title={user.email}>
              {user.email}
            </p>
            <div className="mt-2">{signOutButton}</div>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Celular/tablet: barra superior */}
          <header className="sticky top-0 z-20 border-b border-line bg-page/85 px-4 pt-3 backdrop-blur lg:hidden">
            <div className="mb-2 flex items-center justify-between">
              <Logo christmas={christmas} />
              {signOutButton}
            </div>
            <Nav orientation="horizontal" />
          </header>
          <main className="px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
            {children}
          </main>
        </div>
      </div>
    </Themed>
  );
}
