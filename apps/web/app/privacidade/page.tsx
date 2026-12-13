import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { Card } from "@/components/ui";

/**
 * Política de privacidade pública (a Meta exige uma URL dela para aprovar o app).
 * Revise os textos marcados antes de publicar.
 */
export const metadata: Metadata = {
  title: "Privacidade",
  robots: { index: true, follow: false },
};

export default function PrivacyPage() {
  const handle = process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE?.replace(/^@/, "");
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-8">
        <Logo />
      </div>
      <Card className="space-y-5 p-6 text-sm leading-relaxed text-ink-2 [&_h2]:mt-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-ink">
        <h1 className="text-xl font-semibold text-ink">Política de privacidade da Arena</h1>
        <p>
          A Arena é uma brincadeira {handle ? <>do perfil <strong className="text-ink">@{handle}</strong></> : "do nosso perfil"}{" "}
          no Instagram: todo dia publicamos um vídeo em que os participantes aparecem como bolinhas numa batalha. Esta página
          explica quais dados usamos e como sair.
        </p>

        <h2>Como alguém entra</h2>
        <p>
          Só participa quem pede: a pessoa comenta a palavra-chave num post, recebe uma mensagem nossa no direct e responde
          essa mensagem. Nunca coletamos dados de quem não fez isso.
        </p>

        <h2>Quais dados usamos</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>nome de usuário e nome do perfil;</li>
          <li>foto de perfil (guardamos uma cópia pequena para montar o vídeo);</li>
          <li>se a pessoa segue o perfil (é a regra para participar);</li>
          <li>o comentário de inscrição e o histórico das partidas (posição, vitórias).</li>
        </ul>
        <p>
          Tudo vem da API oficial do Instagram, com a permissão dada ao responder o direct. Não pedimos senha, não vendemos
          nem compartilhamos dados com terceiros, e não usamos os dados para anúncios.
        </p>

        <h2>Onde aparecem</h2>
        <p>
          O nome de usuário e a foto aparecem nos vídeos das partidas, publicados no nosso perfil, e na{" "}
          <a className="text-violet-300 underline" href="/ranking">
            página pública do ranking
          </a>{" "}
          (posição em cada partida e número de vitórias). Quem pede para sair deixa de aparecer no ranking. Os dados ficam
          armazenados em servidores seguros (Supabase), com acesso restrito à administração.
        </p>

        <h2>Visitas à página do ranking</h2>
        <p>
          Contamos quantas pessoas abrem a página do ranking, sem cookies e sem guardar o endereço IP: cada visita vira um
          código embaralhado que muda todo dia e não identifica ninguém. Usamos só para saber quantos acessos o ranking tem.
        </p>

        <h2>Como sair e apagar seus dados</h2>
        <p>
          Mande <strong className="text-ink">SAIR</strong> no direct do perfil. Você sai das próximas partidas na hora e
          não volta automaticamente. Para apagar também a foto e o histórico, peça no mesmo direct
          {contact ? (
            <>
              {" "}
              ou escreva para <a className="text-violet-300 underline" href={`mailto:${contact}`}>{contact}</a>
            </>
          ) : null}
          . Atendemos em até 15 dias. Vídeos já publicados podem continuar no ar.
        </p>
        <p>
          Quem deixa de seguir o perfil também deixa de participar. Você pode ainda remover o acesso do app em
          Instagram → Configurações → Apps e sites.
        </p>

        <h2>Seus direitos (LGPD)</h2>
        <p>
          Você pode pedir acesso, correção ou exclusão dos seus dados a qualquer momento pelos mesmos canais acima.
        </p>
      </Card>
    </main>
  );
}
