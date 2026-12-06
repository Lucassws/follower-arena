import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 text-center">
      <div>
        <p className="text-5xl font-black bg-gradient-to-r from-violet-400 to-blue-400 bg-clip-text text-transparent">404</p>
        <p className="mt-2 text-ink-2">Página não encontrada.</p>
        <Link href="/" className="mt-6 inline-block text-sm text-violet-300 hover:underline">
          Voltar ao dashboard
        </Link>
      </div>
    </main>
  );
}
