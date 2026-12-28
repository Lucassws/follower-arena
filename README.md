# Follower Arena

Plataforma que transforma os participantes de um perfil em uma batalha 2D diária, com vídeo vertical
pronto para publicar.

**Escopo atual:** só Instagram. O TikTok já tem lugar no banco (arenas isoladas por rede) e entra depois.

> **Primeira vez?** Siga o passo a passo [docs/COMECE-AQUI.md](docs/COMECE-AQUI.md): do zero até o sistema no ar.

## Como alguém entra na arena (Instagram)

1. A pessoa comenta a palavra-chave (padrão **ARENA**) no post ou Reel.
2. O sistema manda um direct automático pela API oficial do Instagram.
3. A pessoa responde. O sistema recebe a foto, o nome e a confirmação de que ela segue o perfil, e ela fica **ativa**.
4. Se ainda não segue, recebe um aviso para seguir e responder de novo. Mandar **SAIR** no direct tira a pessoa da arena.

O passo a passo do app da Meta (criar, testar e pedir a aprovação) está em
**[docs/instagram-meta.md](docs/instagram-meta.md)**.

Tudo usa APIs oficiais: não há coleta escondida da lista de seguidores (o que violaria os termos e
arriscaria a conta).

## Fases

| Fase | Conteúdo | Status |
|---|---|---|
| 1 | Estrutura, banco, autenticação, painel | ✅ concluída |
| 2 | Motor do jogo 2D (determinístico, milhares de bolinhas) + jogo visual com pódio | ✅ concluída |
| 3 | Registro das partidas no banco, vídeos 1080×1920 com FFmpeg | ✅ concluída |
| 4 | Agendamento diário, fila, recuperação de falhas, avisos no celular | ✅ concluída |
| 5 | Integração oficial com o Instagram (comentário → direct → confirmação) + guia de aprovação da Meta | ✅ concluída |
| 6 | Testes de performance e otimização | ✅ concluída |

## Estrutura

```
follower-arena/
├─ apps/
│  ├─ web/                  Painel (Next.js 16, React 19, Tailwind 4)
│  ├─ game/                 Jogo visual 1080×1920 (Phaser 3 + Vite)
│  └─ worker/               Partidas e vídeos: calcula, grava no banco, renderiza (Chrome + FFmpeg) e envia
├─ packages/
│  ├─ shared/               Regras puras: snapshots, agenda/fuso, configurações, RNG, participantes fictícios
│  ├─ game-engine/          Física da arena: determinística, sem dependências de navegador
│  ├─ database/             Tipos do banco, cliente service role, scripts (seed, criar admin) e testes do schema
│  └─ instagram/            API oficial do Instagram (login unificado): login, webhook, fluxo de inscrição
├─ supabase/migrations/     Schema SQL (tabelas, constraints, triggers, RLS, storage, fila)
├─ docs/                    Guia do app da Meta (Instagram)
├─ scripts/windows/         Iniciar o worker junto com o Windows
├─ docker/ + docker-compose.yml   Worker num servidor na nuvem
└─ vitest.config.ts
```

## O jogo

### Como funciona uma partida

- Cada participante é uma bolinha com sua foto (ou avatar gerado) e o username.
- As bolinhas vagam sozinhas, colidem e quicam numa arena circular.
- A parede tem uma **abertura vermelha que gira**: quem sai por ela é eliminado.
- Obstáculos (a quantidade é configurável): **bumpers** azuis arremessam, **espinhos** vermelhos tiram vida
  (dois toques estouram a bolinha) e **barras giratórias** rebatem.
- Um controlador de ritmo abre mais ou menos a parede para a partida terminar perto da duração-alvo:
  muitas eliminações no começo e o top 3 por volta de 80% do tempo, para o duelo final ter tempo de tela.
  Se passar do tempo, ninguém é eliminado pelo relógio: a abertura e os espinhos crescem aos poucos até
  alguém cair ou estourar de verdade. O campeão é sempre quem sobreviveu dentro do jogo.
- A posição inicial de cada um é sorteada pela seed do dia, sem vantagem para quem entrou antes ou depois
  (há um teste para isso).
- As bolinhas crescem conforme a arena esvazia. Com até 250 participantes os usernames aparecem, e com até 12
  as fotos passam para alta resolução.
- Sequência na tela: introdução ("HOJE: 2.000 SEGUIDORES NA ARENA!") → 3, 2, 1, VALENDO! → batalha com contador
  e lista de eliminados → "TOP 3!" com câmera lenta → pódio (3º, 2º e 1º revelados um a um, coroa, medalhas,
  confete) → chamada para participar.
- Sons sintetizados no próprio jogo, sem arquivos de terceiros, com volume configurável.

### Rodar o jogo

```powershell
npm run game
```

Abra <http://localhost:5173>. Para escolher a partida, use parâmetros na URL, por exemplo:
`http://localhost:5173/?n=2000&seed=42&battle=45&speed=1&obstacles=6&sound=0`

| Parâmetro | Padrão | Significado |
|---|---|---|
| `n` | 1500 | participantes fictícios |
| `seed` | aleatória | seed da partida (mesma seed = mesma partida) |
| `battle` | 45 | duração-alvo da batalha, em segundos |
| `speed` | 1 | velocidade do jogo (0,25 a 3) |
| `obstacles` | 6 | quantidade de obstáculos (0 a 30) |
| `labels` | 250 | usernames aparecem quando restam até esse número |
| `sound` / `volume` | 1 / 70 | som ligado e volume (0 a 100) |

### Determinismo (por que o vídeo sempre mostra o vencedor certo)

O motor (`packages/game-engine`) é independente do Phaser e roda igual no servidor e no navegador:

- passo fixo de 60 por segundo e RNG com a seed salva em `matches.seed`;
- ordem dos participantes definida pela seed (`prepareRoster`), independente da ordem em que o banco devolve as linhas;
- **trigonometria própria** (`dmath.ts`). `Math.sin`, `Math.atan2`, `Math.pow` e afins podem variar na última casa
  entre Node e navegadores, e numa partida com milhares de colisões isso muda o campeão. Um teste reprova o
  build se alguém usar essas funções no motor.

Conferido na prática: partida de 5.000 participantes com classificação **idêntica, posição por posição**, no
Node (servidor) e no Chrome (navegador).

```powershell
npm run engine:replay -- 5000 7 45 1.3 9
```

Esse comando imprime o pódio e uma "impressão digital" da classificação completa (argumentos: participantes,
seed, duração, velocidade, obstáculos).

### Arena 2.0 (motor 2.0.0)

- **Vida:** cada bolinha tem um anel de vida em volta da foto (verde → amarelo → vermelho). Batidas fortes,
  espinhos e bombas tiram vida; quem zera é **nocauteado**. Também dá para cair pela abertura da parede.
- **Sem nomes durante a luta:** os @ aparecem só no pódio.
- **Eventos aleatórios**, cada vez mais frequentes perto do fim: bomba (com contagem; explode e empurra),
  buraco negro (puxa todo mundo), coração (devolve vida a quem pegar), nova barra giratória e a arena que fecha.
- **Multidões:** até **1.000.000** de participantes. Acima de 3.000 a batalha começa como uma nuvem de pontinhos
  coloridos (sem colisão entre eles acima de 20.000); quando restam 3.000, as fotos aparecem. O worker calcula antes
  quem chega lá e só baixa essas fotos. As bolinhas nunca passam de 40 px de raio: no fim é a **arena que fecha**,
  para os obstáculos e os corações continuarem visíveis.
- **Partidas gigantes (acima de 20.000):** em vez de gravar 1 linha por participante por dia, a lista congelada e a
  classificação completa vão para arquivos compactados no bucket privado `match-data` (cerca de 25 MB por partida de
  1 milhão) e o banco guarda só os 1.000 primeiros colocados (pódio e painel).
- Tudo continua determinístico: o campeão vence dentro do jogo e o vídeo confere o resultado com o do banco.
- Migration `20261205000010_arena_v2.sql`: causa `knockout`, máximo de 1.000.000, bucket `match-data` e as funções
  `start_match_large` / `record_match_outcome_large`.
- Para ver o ritmo: `npx tsx packages/game-engine/scripts/pacing.ts 44 8 "2,10,100,1000,20000"`.

### Arena 2.1: tema de Natal (só visual)

- Configuração `visual_theme` (`default` | `theme`, migration `20261214000014_visual_theme.sql`), válida para
  vídeo, som, ranking e painel. `theme` liga o **tema da data**, pela agenda `THEME_SCHEDULE` em
  `packages/shared/src/theme.ts` (Natal até 25/12/2026, Ano Novo de 26/12 a 02/01/2027). Fora das datas, visual normal.
  O tema de Ano Novo do jogo fica em `apps/game/src/newyear.ts`; temas que já passaram podem ser apagados.
- O worker resolve o tema ao criar a partida e guarda em `settings_snapshot.theme`; o jogo recebe `theme`
  (ou `?theme=natal`/`anonovo` na URL; `npm run video:demo -- --theme anonovo`).
- Jogo (`apps/game/src/theme.ts` → `PALETTES`): fundo vermelho, neve, luzinhas, parede de bengala, estrela no
  lugar do espinho, bola de árvore no lugar do bumper, presente no lugar do coração, bola de árvore
  explosiva no lugar da bomba, gorro no campeão.
  O motor não muda: mesma física, mesmo resultado.
- Som de Natal (`apps/game/src/sounds.ts`): sinos e guizos no lugar dos efeitos, "Jingle Bells" (domínio público)
  baixinho durante a batalha e o refrão no pódio. Tudo sintetizado, sem arquivos de áudio.
- Ranking e painel: classe `.theme-christmas` em `globals.css` (troca violeta/azul por vermelho/dourado) e neve
  em CSS (parada para quem prefere menos movimento). O ranking lê o tema pela função `public_arena_theme`.

## Desempenho

```powershell
npm run engine:bench -- 5000 45
```

5.000 bolinhas: cerca de 0,5 ms por passo de física (uma partida inteira de 45 s simulada em ~1,5 s). No navegador,
5.000 bolinhas são desenhadas de uma única textura (atlas de miniaturas), em WebGL.

## Partidas e vídeos

### Etapas de uma partida

| Etapa | O que acontece | Status |
|---|---|---|
| 1 | Cria a partida do dia e sorteia a seed (uma vez só) | Agendada |
| 2 | Congela a lista de participantes ativos, na ordem sorteada pela seed (`start_match`) | Em andamento |
| 3 | O servidor calcula a partida inteira e grava a classificação completa e o pódio (`record_match_outcome`) | Simulada |
| 4 | O Chrome sem janela grava o jogo quadro a quadro e o FFmpeg monta o MP4 | Gerando vídeo |
| 5 | Confere que o vídeo chegou ao **mesmo resultado** gravado no banco e envia o vídeo ao Storage | Concluída |

- **Idempotente:** se o computador desligar no meio, rodar de novo continua de onde parou. A seed, os participantes e
  o resultado nunca mudam depois de gravados.
- **Vídeo fiel ao resultado:** se o vídeo chegar a um pódio diferente do que está gravado no banco, ele é descartado.
- **Novas tentativas:** o vídeo tem até 3 tentativas automáticas. Cada falha fica registrada nos logs.
- **Vídeo:** MP4 1080×1920, H.264 (High, yuv420p) a 30 fps, áudio AAC 48 kHz, com `faststart` para começar a tocar
  rápido. O teto é de 5 Mbit/s: um vídeo de 60 s fica com ~35 MB, abaixo do limite de upload de 50 MB do plano
  gratuito do Supabase.
- **Duração:** a batalha dura a duração do vídeo configurada no painel menos ~16 s (introdução e pódio). Se o jogo
  passar um pouco do tempo, o vídeo fica um pouco mais longo.
- Cada quadro é desenhado sem pressa, um por um, então o vídeo fica perfeito mesmo num computador lento.
  Num notebook comum, 1 minuto de vídeo leva ~1,5 minuto para gerar (300 ou 2.000 participantes).

### Requisitos

- **FFmpeg** instalado (no Windows: `winget install Gyan.FFmpeg`).
- **Google Chrome** (ou Edge) instalado. O worker usa o navegador da máquina, sem baixar outro.
- Opcional no `.env`: `CHROME_PATH` e `FFMPEG_PATH`, se eles estiverem em lugares diferentes do padrão.

### Comandos

Vídeo de teste, **sem banco**, com participantes fictícios:

```powershell
npm run video:demo -- --n 2000 --seed 7 --out teste.mp4
```

Partida de hoje de verdade (precisa do `.env` e de participantes ativos):

```powershell
npm run match
```

Opções: `--date 2026-12-05`, `--manual` (partida extra, fora da diária) e `--no-render` (só calcula e grava o pódio).

Refazer o vídeo de uma partida já calculada (o id aparece no painel):

```powershell
npm run match:render -- <id-da-partida>
```

No painel, **Partidas** mostra o pódio, a classificação completa (quem saiu, como e quando) e o vídeo de cada
partida, e **Vídeos** lista os vídeos com o player e o download.

## Automação diária

O **worker** é um programa que fica ligado e faz tudo sozinho:

- a cada minuto confere se chegou o horário da partida (configurado no painel, com a automação ligada);
- coloca a partida na **fila** (no próprio Supabase, sem Redis) e a executa até o vídeo ficar pronto;
- avisa que está vivo a cada 30 s: o **Dashboard** mostra "Worker online/offline" e o que ele está fazendo.

Quando algo dá errado:

| Situação | O que acontece |
|---|---|
| Erro numa etapa (internet caiu, Chrome travou…) | Nova tentativa em 1 min, depois em 5 min. Após 3 tentativas, falha de vez e você recebe um aviso |
| Worker desligou no meio da tarefa | Depois de 5 min sem sinal, a tarefa volta para a fila e continua de onde parou |
| PC desligado no horário da partida | A partida roda quando o worker ligar, até 12 h depois do horário. Depois disso o dia é pulado |
| Dois workers ligados (PC e nuvem) | Sem problema: cada tarefa vai para um só e a partida do dia nunca é duplicada |
| Supabase fora do ar | O worker espera 30 s e tenta de novo, sem cair |

Pelo painel, de qualquer lugar (até do celular):

- **Dashboard → Rodar partida de teste:** gera uma partida e um vídeo só para conferir (dá para assistir e
  baixar normalmente). Cada teste novo **apaga o anterior** (resultado, classificação e vídeo), então nunca
  acumula. O teste não conta como partida do dia, não aparece em "Últimos vencedores" e não soma pódios.
- **Dashboard → Rodar partida do dia:** roda agora a partida **oficial** de hoje. Ela vale como a partida do dia:
  no horário automático o worker vê que já existe e não roda outra. Se a de hoje já existir, o botão vira
  **"Rodar partida do dia de novo"** e pede confirmação: *"Você já rodou a partida do dia hoje. Se rodar
  novamente, vai sobrescrever os dados dos atuais ganhadores e o vídeo anterior."* Confirmando, o worker apaga a
  partida anterior (ganhadores, classificação, vídeo e arquivos) e calcula uma nova, com outra seed.
- Só uma partida por vez: enquanto uma está na fila ou rodando, os botões respondem "já existe uma partida na fila".
- **Partida → Gerar vídeo de novo:** quando o vídeo falhou de vez.

**Classificação guardada no banco:** partidas de até 20.000 participantes guardam **todos** em
`match_participants`; as maiores guardam os **1.000 primeiros** (o resto vai para um arquivo no Storage). Ou seja,
o top 1.000 de toda partida está sempre no banco, pronto para uma futura página pública de resultados
(`matches.kind = 'daily'` são as oficiais; ignore `'test'`).

### Rodar o worker

```powershell
npm run worker
```

### Opção A: neste PC, iniciando junto com o Windows

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-worker.ps1 -AcordarAs 19:50
```

- Cria uma tarefa agendada do seu usuário, sem janela, que liga o worker ao entrar no Windows e o religa se ele cair.
- `-AcordarAs 19:50` (opcional) acorda o PC da **suspensão** todo dia nesse horário. Use alguns minutos antes da
  partida. Precisa de "Permitir temporizadores de ativação" ligado em Opções de energia. Com o PC **desligado**
  não tem como: a partida roda quando ele ligar.
- O log fica em `logs\worker.log`.
- Para remover: `scripts\windows\remover-worker.ps1`.

### Opção B: servidor na nuvem (sempre ligado)

Qualquer VPS Linux com Docker serve (2 vCPU e 2 GB de RAM bastam). Lá:

```bash
git clone <seu repositório> follower-arena && cd follower-arena
cp .env.example .env    # preencha como no PC
docker compose up -d --build
docker compose logs -f worker
```

- A imagem já vem com Chromium, FFmpeg e fontes. Sem placa de vídeo, o vídeo é desenhado pelo processador, então
  leva mais tempo (alguns minutos por vídeo).
- Pode deixar o PC e a nuvem ligados ao mesmo tempo. Quando a nuvem estiver funcionando, remova a tarefa do PC.

### Avisos no celular

Configure no `.env` (um ou os dois canais) e reinicie o worker:

- **Telegram:**
  1. No Telegram, fale com **@BotFather** → `/newbot` → copie o token para `TELEGRAM_BOT_TOKEN`.
  2. Mande qualquer mensagem para o seu bot (ele não responde; é normal) e rode `npm run telegram`.
  3. O comando confere o token e mostra a linha `TELEGRAM_CHAT_ID=…`: copie para o `.env` e rode de novo para
     receber uma mensagem de teste.
- **Discord/Slack:** crie um webhook no canal e cole a URL em `ALERT_WEBHOOK_URL`.

Você recebe "🎬 vídeo pronto" com o pódio e "⚠️ falhou" quando uma tarefa desiste. Para receber só as falhas, use
`ALERT_ON_SUCCESS=0`. Com `PANEL_URL`, os avisos trazem o link da partida.

**O vídeo vai junto no Telegram:** quando a partida (do dia ou de teste) termina, o robô manda o próprio MP4 com o
pódio na legenda, pronto para baixar e postar. Robôs do Telegram só enviam arquivos de até 50 MB; se o vídeo for
maior (ou o envio falhar), chega um link para baixar que vale 7 dias. Para receber só o texto, use
`TELEGRAM_SEND_VIDEO=0`. O Discord/Slack recebe só o texto.

**Legenda pronta:** logo depois do vídeo chega, numa mensagem separada, a legenda para o post (data, número de
participantes, pódio com @, como entrar com a palavra-chave e o horário das Configurações, e hashtags). No
Telegram, segure o dedo nela → Copiar. O texto fica em `apps/worker/src/caption.ts`. Para desligar:
`TELEGRAM_SEND_CAPTION=0`.

## Postar no Instagram sozinho

Com **Configurações → Agendamento → Postar no Instagram sozinho** ligado, o vídeo da **partida do dia** sai como Reel
assim que fica pronto, com a mesma legenda do Telegram. A capa é o pódio (0,3 s antes do fim).

- Precisa da permissão `instagram_content_publish`: passo a passo em
  [docs/instagram-meta.md](docs/instagram-meta.md#postar-reels-sozinho). O cartão da conexão mostra "Postar Reels: Liberado".
- Partida de teste, extra ou vídeo antigo refeito **nunca** são postados. Partida do dia que já estava pronta quando
  chega o horário também não.
- **No máximo um post por dia** (tabela `instagram_posts`): rodar a partida do dia de novo não posta outra vez.
- Se falhar, tenta de novo em 1, 5 e 25 min. Se desistir (ou faltar a permissão), chega um aviso para postar à mão.
- Código: `packages/instagram/src/publish.ts` e `apps/worker/src/publish.ts`. Migration 16.

## Ranking público (`/ranking`)

Página aberta, sem login, para os seguidores: `https://<seu-painel>/ranking`.

- `/ranking`: a última partida (pódio, classificação paginada de 100 em 100, busca pelo @), os maiores
  campeões e as partidas anteriores.
- `/ranking/AAAA-MM-DD`: a partida daquele dia, com setas para o dia anterior e o seguinte.
- `/ranking/historico`: todas as partidas, com o campeão de cada uma.

Segurança: o visitante usa a chave pública (`anon`), que **não lê nenhuma tabela**. A página só chama as
funções `public_arena_matches`, `public_arena_match`, `public_arena_ranking` e `public_arena_champions`
(migration 12). Elas devolvem só partidas do dia concluídas (nunca teste ou em andamento) e só posição, @, foto,
causa e tempo. Quem foi excluído (pediu para sair) aparece como "Participante removido". O `proxy.ts` libera
apenas `/ranking` e as páginas abaixo dele; o resto do painel continua exigindo login.

**Métricas de acesso (painel → Acessos ao ranking):** visitantes por dia, visualizações, visitas (quem chegou de
fora), buscas pelo @, de onde vieram (Instagram, direto, Google...), celular × computador e as partidas antigas
mais abertas, em 7, 30 ou 90 dias. Cada página do ranking avisa `/api/ranking/view`; o servidor descarta robôs e
prévias de link e grava em `page_views` só um código embaralhado (IP + navegador + data) que muda todo dia, sem
cookie e sem IP. Só o servidor grava (`track_page_view`, service_role) e só o admin lê, resumido
(`ranking_view_daily`, `ranking_view_breakdown`). Migration 13.

## Instagram

Como funciona por dentro:

- A Meta chama `https://SEU-PAINEL/api/instagram/webhook` a cada comentário ou mensagem. A rota confere a
  assinatura (segredo do app), guarda o evento e responde na hora. O tratamento roda logo em seguida.
- Eventos repetidos pela Meta são ignorados. Se algo falhar (ex.: Instagram fora do ar), o **worker** tenta de novo
  em 1, 5, 25 e 60 min.
- A decisão (mandar direct, confirmar, pedir para seguir, ignorar) fica no banco, em funções testadas.
- O login usa o **login unificado** da Meta (o único disponível para apps novos desde o fim de outubro de 2026).
  O token de acesso fica numa tabela que nem o painel consegue ler. Com a configuração "Expiração: Nunca" ele não
  vence; se a Meta recusar o acesso, o worker avisa no celular.
- A cada hora o worker reconfere alguns participantes (cada um no máximo uma vez por semana): quem deixou de seguir
  fica inativo, e a foto é atualizada.

No painel:

- **Configurações → Conexão com o Instagram**: conectar/reconectar, validade do acesso, último evento recebido e os
  dados para colar no painel da Meta. Também estão lá os textos dos directs.
- **Inscrições**: cada comentário e em que etapa está.
- **Participante → Apagar dados desta pessoa**: atende a pedidos de exclusão (LGPD). Nome e foto somem de tudo,
  inclusive dos pódios, e a pessoa nunca volta sozinha.
- **/privacidade**: página pública com a política de privacidade, que a Meta exige.

### Problemas que já aconteceram na instalação (e a solução)

A lista completa, com o passo a passo, está em [docs/instagram-meta.md](docs/instagram-meta.md#problemas-que-já-enfrentamos).
Resumo:

| Sintoma | Causa | Solução |
|---|---|---|
| Build da Vercel falha com "you're trying to use TypeScript but do not have the required package(s)" | A Vercel instala só as dependências de `apps/web` | Já corrigido: `typescript` e `@types/node` estão no `apps/web/package.json` |
| Ao conectar: `null value in column "expires_at"` e o painel não muda para "Conectado" | Faltou a migration 9 (login unificado, acesso que não vence) | Rodar `20261205000009_unified_login.sql` e clicar em Reconectar |
| Comentário ARENA não gera direct; nada em Inscrições | Campos `comments`/`messages` aparecendo como **"Cancelou a assinatura"** no painel da Meta | Webhooks → assinar os dois campos (tem que aparecer "Assinado") |
| Parou de chegar comentário de repente (worker online, webhook respondendo) | A Meta pediu **verificação de identidade** da conta de desenvolvedor e pausou os avisos | Concluir a verificação no aviso do painel da Meta (developers.facebook.com) |
| Log "Chegou evento do Instagram para um perfil que não está conectado (ID 0)" | Foi o botão **Testar** da página de Webhooks da Meta: ele manda um evento de exemplo, de mentira | Nada: é esperado. Para testar de verdade, comente ARENA num post |
| Depois de trocar o @ do perfil | O ID do Instagram não muda, só o nome | Clicar em Reconectar (atualiza o @) e trocar `NEXT_PUBLIC_INSTAGRAM_HANDLE` na Vercel + Redeploy |
| Comentário de uma conta específica nunca chega | Conta **privada** ou comentário ocultado pelo filtro do Instagram | Pedir para a pessoa deixar o perfil público e comentar de novo |

### Banco de dados

| Tabela | Para quê |
|---|---|
| `social_accounts` | Uma arena por rede |
| `followers` | Participantes. Chave = ID da rede, nunca o username |
| `follower_events` | Histórico de entradas, saídas e mudanças (preenchido por trigger) |
| `entry_requests` | Inscrições por comentário (um comentário = no máximo uma inscrição) |
| `follower_snapshots` / `_items` | Capturas completas (ex.: arquivo exportado), aplicadas por `apply_follower_snapshot()` |
| `sync_runs` | Toda execução de sincronização |
| `matches` | Partidas (uma diária por rede e data, seed salva). `kind`: `daily` (oficial), `manual` (extra, antigas) ou `test` (só a última fica) |
| `match_participants` / `match_results` | Quem jogou e o pódio (permanente) |
| `render_jobs` | Geração de vídeo (um job por partida) |
| `application_settings` | Configurações de cada arena |
| `automation_logs` | Logs, alertas e erros |
| `admin_users` | Quem pode acessar o painel |
| `jobs` / `worker_status` | Fila de tarefas e workers online |
| `instagram_credentials` | Token de acesso (só servidor) |
| `instagram_posts` | Reel de cada dia (um por arena e data) |
| `instagram_events` | Comentários e mensagens recebidos pelo webhook (com novas tentativas) |

Garantias que o próprio banco aplica:

- Uma arena nunca enxerga os participantes de outra (chaves estrangeiras compostas).
- Captura incompleta não remove ninguém. Captura que removeria mais de 50% dos ativos é recusada inteira.
- Participante excluído manualmente (ex.: LGPD) nunca volta sozinho.
- A seed não muda depois que a partida começa, partida concluída não volta atrás e o pódio não pode ser alterado.
- RLS: só admins leem. O painel só pode alterar as configurações e o status de participantes.

## Instalação local

Requisitos: **Node.js 22+** e um projeto no **Supabase** (o plano gratuito serve).

### 1. Dependências

```powershell
npm install
```

### 2. Criar o projeto no Supabase

1. Crie um projeto em <https://supabase.com/dashboard>.
2. **Authentication → Sign In / Providers → Email**: desative **"Allow new users to sign up"**.
   Só o script de admin cria contas.
3. **SQL Editor**: rode, **nesta ordem**, o conteúdo de cada arquivo de `supabase/migrations/`:
   1. `20261205000001_initial_schema.sql`
   2. `20261205000002_storage.sql`
   3. `20261205000003_dashboard_functions.sql`
   4. `20261205000004_match_pipeline.sql`
   5. `20261205000005_job_queue.sql`
   6. `20261205000006_instagram.sql`
   7. `20261205000007_service_role_grants.sql`
   8. `20261205000008_reset_seed_data.sql`
   9. `20261205000009_unified_login.sql`
   10. `20261205000010_arena_v2.sql`
   11. `20261206000011_test_and_rerun.sql` (botões "partida de teste" e "partida do dia")
   12. `20261208000012_public_ranking.sql` (página pública `/ranking`)
   13. `20261213000013_ranking_views.sql` (métricas de acesso ao ranking)
   14. `20261214000014_visual_theme.sql` (tema visual: Natal)
   15. `20261214000015_visual_theme_grant.sql` (libera salvar o tema pelo painel)
   16. `20261227000016_instagram_publish.sql` (postar no Instagram sozinho)

   (Com a [Supabase CLI](https://supabase.com/docs/guides/cli) instalada, use `supabase link` e depois `supabase db push`.)

### 3. Variáveis de ambiente

Copie `.env.example` para `.env` (na raiz) e preencha com os dados de **Project Settings → API**:

| Variável | Onde usar |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL do projeto |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave `anon` / publishable |
| `SUPABASE_SERVICE_ROLE_KEY` | chave `service_role` / secret. **Privada**: nunca vai para o navegador |

### 4. Criar seu usuário administrador

```powershell
npm run admin:create -- --email voce@exemplo.com --password "uma-senha-forte"
```

### 5. Gerar participantes fictícios (opcional)

Simula 30 dias de entradas e saídas (cerca de 1.800 participantes) para testar o painel:

```powershell
npm run db:seed
```

Para apagar só os dados fictícios (eles têm origem "Fictício" e IDs `seed_…`):

```powershell
npm run db:seed:reset
```

### 6. Rodar o painel

```powershell
npm run dev
```

Acesse <http://localhost:3000>. O painel é responsivo e funciona no celular.

## Testes

```powershell
npm test
```

São 151 testes. Os do banco rodam as **migrations reais** num Postgres em memória (PGlite), sem Docker e
sem conta no Supabase. Eles cobrem:

- Instagram: fluxo completo comentário → direct → confirmação, quem não segue, webhook repetido, anti-spam de
  24 h, inscrição só pelo direct, SAIR, troca de foto, reverificação, novas tentativas dos eventos, assinatura do
  webhook, palavra-chave (acentos, #, letras repetidas, erro de digitação, "eu quero"), apagar dados (LGPD) e o token invisível para o painel;
- fila: sem duplicar a tarefa diária, cada tarefa para um único worker, nova tentativa com espera crescente,
  desistência no limite, recuperação de worker que caiu, botões do painel só para admin;
- agenda: horário e fuso, partida atrasada (PC ligado depois) até 12 h, automação desligada;
- registro das partidas, com o motor de verdade: participantes congelados, pódio igual ao calculado, classificação
  completa, job do vídeo, repetição segura, recusa de participante inativo ou de outra arena, recusa de resultado
  diferente ou incompleto e bloqueio dessas funções para o painel;
- carga: a partida com 20.000 participantes no banco (congelar a lista, gravar a classificação inteira e o job
  do vídeo) e o ritmo das partidas com 2, 3, 5, 10, 30, 100 e 1.000 participantes (todas terminam sozinhas, perto
  da duração-alvo);
- motor do jogo: mesma seed = mesmo resultado, seeds diferentes = partidas diferentes, um único campeão e pódio
  válido, duração perto do alvo, casos com 1, 2 e 3 participantes, 5.000 participantes em tempo hábil, precisão da
  trigonometria própria e a trava contra funções de `Math` não determinísticas;
- cadastro de seguidores, novos seguidores e unfollows (incluindo o exemplo lucas/ana/pedro/maria da especificação);
- captura incompleta e captura quebrada (não remove ninguém);
- duplicidade (mesmo ID, troca de username, mesmo comentário);
- uma partida diária por data, seed imutável e pódio permanente;
- isolamento entre arenas;
- RLS: quem não é admin não vê nem altera nada;
- agenda e fuso horário (America/Sao_Paulo) e validação das configurações.

Outros comandos:

```powershell
npm run typecheck
```

```powershell
npm run build
```

## Desempenho

Medido num PC comum (Windows, Chrome do sistema, vídeo de 60 s a 30 q/s). "Total" é o tempo para gerar o MP4:

| Participantes | Antes da Fase 6 | Agora | Observação |
|---|---|---|---|
| 300 | 75 s | 40 s | |
| 2.000 | 129 s | 60 s | |
| 5.000 | falhava (tempo esgotado) | 75 s | |
| 20.000 | — | 132 s (1ª vez) / 102 s (fotos em cache) | 24 s só decodificando fotos no navegador |
| 20.000 (Arena 2.0) | — | 61 s | começa como "poeira"; só baixa as fotos de quem chega aos 3.000 finais |
| 100.000 (Arena 2.0) | — | 72 s | idem |

O que mudou:

- **Compressão dos quadros em paralelo** (workers no navegador): era o gargalo, 27 ms por quadro em fila única;
- **Fotos baixadas antes** pelo worker, 48 ao mesmo tempo, com nova tentativa, e **guardadas em cache**: a partida
  do dia seguinte só baixa quem é novo (fotos sem uso há 30 dias são apagadas);
- **Áudio montado aos poucos** (antes criava milhares de sons de uma vez: 26 s → 2 s);
- atlas de fotos que se adapta acima de 16 mil participantes;
- **ritmo das arenas pequenas**: com poucos participantes a partida acabava cedo demais (2 pessoas: 4 s de 44).
  Agora os 3 finalistas ficam protegidos até a reta final e toda arena dura perto do alvo (versão do motor 1.2.0).

Para medir na sua máquina (gera fotos de teste locais, não usa o Supabase):

```powershell
npm run perf -- --n 300,2000,5000
```

Opções: `--latency 60` (atraso simulado das fotos, ms), `--video 60`, `--fps 30`, `--no-photos`, `--warm` (usa o
cache de fotos). Para ver o ritmo do jogo em vários tamanhos de arena:

```powershell
npx tsx packages/game-engine/scripts/pacing.ts 44 20
```

Variáveis opcionais no `.env` do worker:

- `AVATAR_CACHE_DIR`: pasta do cache de fotos (padrão: pasta temporária do sistema). No Docker já vem num volume
  próprio (`avatar-cache`), que sobrevive a atualizações;
- `RENDER_FRAME_BATCH`: quadros por lote entre o Node e o navegador (padrão 8).

Servidor (VPS), recomendação (não medida num VPS): 2 GB de RAM até ~5.000 participantes; acima de 10.000, 4–8 GB. Sem GPU o Chrome
desenha por software: funciona, mas espere em torno do dobro do tempo dos números acima (não medido aqui).

## Segurança

- A chave `service_role` só existe em `packages/database/src/server.ts` (servidor e scripts). O painel usa a sessão do admin
  e o banco filtra tudo por RLS.
- O proxy (`apps/web/proxy.ts`) renova a sessão e manda quem não está logado para o login. Cada página e cada ação também
  verifica, no servidor, se o usuário é admin.
- Os vídeos ficam num bucket privado e o painel acessa por URLs assinadas válidas por 1 hora.
- Instagram: login oficial (a senha nunca passa pelo sistema), troca do código pelo token só no servidor, proteção
  contra CSRF no login (`state`), webhook só aceita chamadas assinadas e o token fica fora do alcance do painel.
