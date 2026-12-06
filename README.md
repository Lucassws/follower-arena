# Follower Arena

Plataforma que transforma os participantes de um perfil em uma batalha 2D diÃ¡ria, com vÃ­deo vertical
pronto para publicar.

**Escopo atual:** sÃ³ Instagram. O TikTok jÃ¡ tem lugar no banco (arenas isoladas por rede) e entra depois.

> **Primeira vez?** Siga o passo a passo [docs/COMECE-AQUI.md](docs/COMECE-AQUI.md): do zero atÃ© o sistema no ar.

## Como alguÃ©m entra na arena (Instagram)

1. A pessoa comenta a palavra-chave (padrÃ£o **ARENA**) no post ou Reel.
2. O sistema manda um direct automÃ¡tico pela API oficial do Instagram.
3. A pessoa responde. O sistema recebe a foto, o nome e a confirmaÃ§Ã£o de que ela segue o perfil, e ela fica **ativa**.
4. Se ainda nÃ£o segue, recebe um aviso para seguir e responder de novo. Mandar **SAIR** no direct tira a pessoa da arena.

O passo a passo do app da Meta (criar, testar e pedir a aprovaÃ§Ã£o) estÃ¡ em
**[docs/instagram-meta.md](docs/instagram-meta.md)**.

Tudo usa APIs oficiais: nÃ£o hÃ¡ coleta escondida da lista de seguidores (o que violaria os termos e
arriscaria a conta).

## Fases

| Fase | ConteÃºdo | Status |
|---|---|---|
| 1 | Estrutura, banco, autenticaÃ§Ã£o, painel | âœ… concluÃ­da |
| 2 | Motor do jogo 2D (determinÃ­stico, milhares de bolinhas) + jogo visual com pÃ³dio | âœ… concluÃ­da |
| 3 | Registro das partidas no banco, vÃ­deos 1080Ã—1920 com FFmpeg | âœ… concluÃ­da |
| 4 | Agendamento diÃ¡rio, fila, recuperaÃ§Ã£o de falhas, avisos no celular | âœ… concluÃ­da |
| 5 | IntegraÃ§Ã£o oficial com o Instagram (comentÃ¡rio â†’ direct â†’ confirmaÃ§Ã£o) + guia de aprovaÃ§Ã£o da Meta | âœ… concluÃ­da |
| 6 | Testes de performance e otimizaÃ§Ã£o | âœ… concluÃ­da |

## Estrutura

```
follower-arena/
â”œâ”€ apps/
â”‚  â”œâ”€ web/                  Painel (Next.js 16, React 19, Tailwind 4)
â”‚  â”œâ”€ game/                 Jogo visual 1080Ã—1920 (Phaser 3 + Vite)
â”‚  â””â”€ worker/               Partidas e vÃ­deos: calcula, grava no banco, renderiza (Chrome + FFmpeg) e envia
â”œâ”€ packages/
â”‚  â”œâ”€ shared/               Regras puras: snapshots, agenda/fuso, configuraÃ§Ãµes, RNG, participantes fictÃ­cios
â”‚  â”œâ”€ game-engine/          FÃ­sica da arena: determinÃ­stica, sem dependÃªncias de navegador
â”‚  â”œâ”€ database/             Tipos do banco, cliente service role, scripts (seed, criar admin) e testes do schema
â”‚  â””â”€ instagram/            API oficial do Instagram (login unificado): login, webhook, fluxo de inscriÃ§Ã£o
â”œâ”€ supabase/migrations/     Schema SQL (tabelas, constraints, triggers, RLS, storage, fila)
â”œâ”€ docs/                    Guia do app da Meta (Instagram)
â”œâ”€ scripts/windows/         Iniciar o worker junto com o Windows
â”œâ”€ docker/ + docker-compose.yml   Worker num servidor na nuvem
â””â”€ vitest.config.ts
```

## O jogo

### Como funciona uma partida

- Cada participante Ã© uma bolinha com sua foto (ou avatar gerado) e o username.
- As bolinhas vagam sozinhas, colidem e quicam numa arena circular.
- A parede tem uma **abertura vermelha que gira**: quem sai por ela Ã© eliminado.
- ObstÃ¡culos (a quantidade Ã© configurÃ¡vel): **bumpers** azuis arremessam, **espinhos** vermelhos tiram vida
  (dois toques estouram a bolinha) e **barras giratÃ³rias** rebatem.
- Um controlador de ritmo abre mais ou menos a parede para a partida terminar perto da duraÃ§Ã£o-alvo:
  muitas eliminaÃ§Ãµes no comeÃ§o e o top 3 por volta de 80% do tempo, para o duelo final ter tempo de tela.
  Se passar do tempo, ninguÃ©m Ã© eliminado pelo relÃ³gio: a abertura e os espinhos crescem aos poucos atÃ©
  alguÃ©m cair ou estourar de verdade. O campeÃ£o Ã© sempre quem sobreviveu dentro do jogo.
- A posiÃ§Ã£o inicial de cada um Ã© sorteada pela seed do dia, sem vantagem para quem entrou antes ou depois
  (hÃ¡ um teste para isso).
- As bolinhas crescem conforme a arena esvazia. Com atÃ© 250 participantes os usernames aparecem, e com atÃ© 12
  as fotos passam para alta resoluÃ§Ã£o.
- SequÃªncia na tela: introduÃ§Ã£o ("HOJE: 2.000 SEGUIDORES NA ARENA!") â†’ 3, 2, 1, VALENDO! â†’ batalha com contador
  e lista de eliminados â†’ "TOP 3!" com cÃ¢mera lenta â†’ pÃ³dio (3Âº, 2Âº e 1Âº revelados um a um, coroa, medalhas,
  confete) â†’ chamada para participar.
- Sons sintetizados no prÃ³prio jogo, sem arquivos de terceiros, com volume configurÃ¡vel.

### Rodar o jogo

```powershell
npm run game
```

Abra <http://localhost:5173>. Para escolher a partida, use parÃ¢metros na URL, por exemplo:
`http://localhost:5173/?n=2000&seed=42&battle=45&speed=1&obstacles=6&sound=0`

| ParÃ¢metro | PadrÃ£o | Significado |
|---|---|---|
| `n` | 1500 | participantes fictÃ­cios |
| `seed` | aleatÃ³ria | seed da partida (mesma seed = mesma partida) |
| `battle` | 45 | duraÃ§Ã£o-alvo da batalha, em segundos |
| `speed` | 1 | velocidade do jogo (0,25 a 3) |
| `obstacles` | 6 | quantidade de obstÃ¡culos (0 a 30) |
| `labels` | 250 | usernames aparecem quando restam atÃ© esse nÃºmero |
| `sound` / `volume` | 1 / 70 | som ligado e volume (0 a 100) |

### Determinismo (por que o vÃ­deo sempre mostra o vencedor certo)

O motor (`packages/game-engine`) Ã© independente do Phaser e roda igual no servidor e no navegador:

- passo fixo de 60 por segundo e RNG com a seed salva em `matches.seed`;
- ordem dos participantes definida pela seed (`prepareRoster`), independente da ordem em que o banco devolve as linhas;
- **trigonometria prÃ³pria** (`dmath.ts`). `Math.sin`, `Math.atan2`, `Math.pow` e afins podem variar na Ãºltima casa
  entre Node e navegadores, e numa partida com milhares de colisÃµes isso muda o campeÃ£o. Um teste reprova o
  build se alguÃ©m usar essas funÃ§Ãµes no motor.

Conferido na prÃ¡tica: partida de 5.000 participantes com classificaÃ§Ã£o **idÃªntica, posiÃ§Ã£o por posiÃ§Ã£o**, no
Node (servidor) e no Chrome (navegador).

```powershell
npm run engine:replay -- 5000 7 45 1.3 9
```

Esse comando imprime o pÃ³dio e uma "impressÃ£o digital" da classificaÃ§Ã£o completa (argumentos: participantes,
seed, duraÃ§Ã£o, velocidade, obstÃ¡culos).

### Arena 2.0 (motor 2.0.0)

- **Vida:** cada bolinha tem um anel de vida em volta da foto (verde â†’ amarelo â†’ vermelho). Batidas fortes,
  espinhos e bombas tiram vida; quem zera Ã© **nocauteado**. TambÃ©m dÃ¡ para cair pela abertura da parede.
- **Sem nomes durante a luta:** os @ aparecem sÃ³ no pÃ³dio.
- **Eventos aleatÃ³rios**, cada vez mais frequentes perto do fim: bomba (com contagem; explode e empurra),
  buraco negro (puxa todo mundo), coraÃ§Ã£o (devolve vida a quem pegar), nova barra giratÃ³ria e a arena que fecha.
- **MultidÃµes:** atÃ© **1.000.000** de participantes. Acima de 3.000 a batalha comeÃ§a como uma nuvem de pontinhos
  coloridos (sem colisÃ£o entre eles acima de 20.000); quando restam 3.000, as fotos aparecem. O worker calcula antes
  quem chega lÃ¡ e sÃ³ baixa essas fotos. As bolinhas nunca passam de 40 px de raio: no fim Ã© a **arena que fecha**,
  para os obstÃ¡culos e os coraÃ§Ãµes continuarem visÃ­veis.
- **Partidas gigantes (acima de 20.000):** em vez de gravar 1 linha por participante por dia, a lista congelada e a
  classificaÃ§Ã£o completa vÃ£o para arquivos compactados no bucket privado `match-data` (cerca de 25 MB por partida de
  1 milhÃ£o) e o banco guarda sÃ³ os 1.000 primeiros colocados (pÃ³dio e painel).
- Tudo continua determinÃ­stico: o campeÃ£o vence dentro do jogo e o vÃ­deo confere o resultado com o do banco.
- Migration `20261205000010_arena_v2.sql`: causa `knockout`, mÃ¡ximo de 1.000.000, bucket `match-data` e as funÃ§Ãµes
  `start_match_large` / `record_match_outcome_large`.
- Para ver o ritmo: `npx tsx packages/game-engine/scripts/pacing.ts 44 8 "2,10,100,1000,20000"`.

## Desempenho

```powershell
npm run engine:bench -- 5000 45
```

5.000 bolinhas: cerca de 0,5 ms por passo de fÃ­sica (uma partida inteira de 45 s simulada em ~1,5 s). No navegador,
5.000 bolinhas sÃ£o desenhadas de uma Ãºnica textura (atlas de miniaturas), em WebGL.

## Partidas e vÃ­deos

### Etapas de uma partida

| Etapa | O que acontece | Status |
|---|---|---|
| 1 | Cria a partida do dia e sorteia a seed (uma vez sÃ³) | Agendada |
| 2 | Congela a lista de participantes ativos, na ordem sorteada pela seed (`start_match`) | Em andamento |
| 3 | O servidor calcula a partida inteira e grava a classificaÃ§Ã£o completa e o pÃ³dio (`record_match_outcome`) | Simulada |
| 4 | O Chrome sem janela grava o jogo quadro a quadro e o FFmpeg monta o MP4 | Gerando vÃ­deo |
| 5 | Confere que o vÃ­deo chegou ao **mesmo resultado** gravado no banco e envia o vÃ­deo ao Storage | ConcluÃ­da |

- **Idempotente:** se o computador desligar no meio, rodar de novo continua de onde parou. A seed, os participantes e
  o resultado nunca mudam depois de gravados.
- **VÃ­deo fiel ao resultado:** se o vÃ­deo chegar a um pÃ³dio diferente do que estÃ¡ gravado no banco, ele Ã© descartado.
- **Novas tentativas:** o vÃ­deo tem atÃ© 3 tentativas automÃ¡ticas. Cada falha fica registrada nos logs.
- **VÃ­deo:** MP4 1080Ã—1920, H.264 (High, yuv420p) a 30 fps, Ã¡udio AAC 48 kHz, com `faststart` para comeÃ§ar a tocar
  rÃ¡pido. O teto Ã© de 5 Mbit/s: um vÃ­deo de 60 s fica com ~35 MB, abaixo do limite de upload de 50 MB do plano
  gratuito do Supabase.
- **DuraÃ§Ã£o:** a batalha dura a duraÃ§Ã£o do vÃ­deo configurada no painel menos ~16 s (introduÃ§Ã£o e pÃ³dio). Se o jogo
  passar um pouco do tempo, o vÃ­deo fica um pouco mais longo.
- Cada quadro Ã© desenhado sem pressa, um por um, entÃ£o o vÃ­deo fica perfeito mesmo num computador lento.
  Num notebook comum, 1 minuto de vÃ­deo leva ~1,5 minuto para gerar (300 ou 2.000 participantes).

### Requisitos

- **FFmpeg** instalado (no Windows: `winget install Gyan.FFmpeg`).
- **Google Chrome** (ou Edge) instalado. O worker usa o navegador da mÃ¡quina, sem baixar outro.
- Opcional no `.env`: `CHROME_PATH` e `FFMPEG_PATH`, se eles estiverem em lugares diferentes do padrÃ£o.

### Comandos

VÃ­deo de teste, **sem banco**, com participantes fictÃ­cios:

```powershell
npm run video:demo -- --n 2000 --seed 7 --out teste.mp4
```

Partida de hoje de verdade (precisa do `.env` e de participantes ativos):

```powershell
npm run match
```

OpÃ§Ãµes: `--date 2026-12-05`, `--manual` (partida extra, fora da diÃ¡ria) e `--no-render` (sÃ³ calcula e grava o pÃ³dio).

Refazer o vÃ­deo de uma partida jÃ¡ calculada (o id aparece no painel):

```powershell
npm run match:render -- <id-da-partida>
```

No painel, **Partidas** mostra o pÃ³dio, a classificaÃ§Ã£o completa (quem saiu, como e quando) e o vÃ­deo de cada
partida, e **VÃ­deos** lista os vÃ­deos com o player e o download.

## AutomaÃ§Ã£o diÃ¡ria

O **worker** Ã© um programa que fica ligado e faz tudo sozinho:

- a cada minuto confere se chegou o horÃ¡rio da partida (configurado no painel, com a automaÃ§Ã£o ligada);
- coloca a partida na **fila** (no prÃ³prio Supabase, sem Redis) e a executa atÃ© o vÃ­deo ficar pronto;
- avisa que estÃ¡ vivo a cada 30 s: o **Dashboard** mostra "Worker online/offline" e o que ele estÃ¡ fazendo.

Quando algo dÃ¡ errado:

| SituaÃ§Ã£o | O que acontece |
|---|---|
| Erro numa etapa (internet caiu, Chrome travouâ€¦) | Nova tentativa em 1 min, depois em 5 min. ApÃ³s 3 tentativas, falha de vez e vocÃª recebe um aviso |
| Worker desligou no meio da tarefa | Depois de 5 min sem sinal, a tarefa volta para a fila e continua de onde parou |
| PC desligado no horÃ¡rio da partida | A partida roda quando o worker ligar, atÃ© 12 h depois do horÃ¡rio. Depois disso o dia Ã© pulado |
| Dois workers ligados (PC e nuvem) | Sem problema: cada tarefa vai para um sÃ³ e a partida do dia nunca Ã© duplicada |
| Supabase fora do ar | O worker espera 30 s e tenta de novo, sem cair |

Pelo painel, de qualquer lugar (atÃ© do celular):

- **Dashboard â†’ Rodar partida agora:** partida extra, fora da diÃ¡ria.
- **Partida â†’ Gerar vÃ­deo de novo:** quando o vÃ­deo falhou de vez.

### Rodar o worker

```powershell
npm run worker
```

### OpÃ§Ã£o A: neste PC, iniciando junto com o Windows

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-worker.ps1 -AcordarAs 19:50
```

- Cria uma tarefa agendada do seu usuÃ¡rio, sem janela, que liga o worker ao entrar no Windows e o religa se ele cair.
- `-AcordarAs 19:50` (opcional) acorda o PC da **suspensÃ£o** todo dia nesse horÃ¡rio. Use alguns minutos antes da
  partida. Precisa de "Permitir temporizadores de ativaÃ§Ã£o" ligado em OpÃ§Ãµes de energia. Com o PC **desligado**
  nÃ£o tem como: a partida roda quando ele ligar.
- O log fica em `logs\worker.log`.
- Para remover: `scripts\windows\remover-worker.ps1`.

### OpÃ§Ã£o B: servidor na nuvem (sempre ligado)

Qualquer VPS Linux com Docker serve (2 vCPU e 2 GB de RAM bastam). LÃ¡:

```bash
git clone <seu repositÃ³rio> follower-arena && cd follower-arena
cp .env.example .env    # preencha como no PC
docker compose up -d --build
docker compose logs -f worker
```

- A imagem jÃ¡ vem com Chromium, FFmpeg e fontes. Sem placa de vÃ­deo, o vÃ­deo Ã© desenhado pelo processador, entÃ£o
  leva mais tempo (alguns minutos por vÃ­deo).
- Pode deixar o PC e a nuvem ligados ao mesmo tempo. Quando a nuvem estiver funcionando, remova a tarefa do PC.

### Avisos no celular

Configure no `.env` (um ou os dois canais) e reinicie o worker:

- **Telegram:**
  1. No Telegram, fale com **@BotFather** â†’ `/newbot` â†’ copie o token para `TELEGRAM_BOT_TOKEN`.
  2. Mande qualquer mensagem para o seu bot e abra `https://api.telegram.org/bot<TOKEN>/getUpdates` no navegador.
  3. Copie o nÃºmero de `"chat":{"id":â€¦}` para `TELEGRAM_CHAT_ID`.
- **Discord/Slack:** crie um webhook no canal e cole a URL em `ALERT_WEBHOOK_URL`.

VocÃª recebe "ðŸŽ¬ vÃ­deo pronto" com o pÃ³dio e "âš ï¸ falhou" quando uma tarefa desiste. Para receber sÃ³ as falhas, use
`ALERT_ON_SUCCESS=0`. Com `PANEL_URL`, os avisos trazem o link da partida.

## Instagram

Como funciona por dentro:

- A Meta chama `https://SEU-PAINEL/api/instagram/webhook` a cada comentÃ¡rio ou mensagem. A rota confere a
  assinatura (segredo do app), guarda o evento e responde na hora. O tratamento roda logo em seguida.
- Eventos repetidos pela Meta sÃ£o ignorados. Se algo falhar (ex.: Instagram fora do ar), o **worker** tenta de novo
  em 1, 5, 25 e 60 min.
- A decisÃ£o (mandar direct, confirmar, pedir para seguir, ignorar) fica no banco, em funÃ§Ãµes testadas.
- O login usa o **login unificado** da Meta (o Ãºnico disponÃ­vel para apps novos desde o fim de outubro de 2026).
  O token de acesso fica numa tabela que nem o painel consegue ler. Com a configuraÃ§Ã£o "ExpiraÃ§Ã£o: Nunca" ele nÃ£o
  vence; se a Meta recusar o acesso, o worker avisa no celular.
- A cada hora o worker reconfere alguns participantes (cada um no mÃ¡ximo uma vez por semana): quem deixou de seguir
  fica inativo, e a foto Ã© atualizada.

No painel:

- **ConfiguraÃ§Ãµes â†’ ConexÃ£o com o Instagram**: conectar/reconectar, validade do acesso, Ãºltimo evento recebido e os
  dados para colar no painel da Meta. TambÃ©m estÃ£o lÃ¡ os textos dos directs.
- **InscriÃ§Ãµes**: cada comentÃ¡rio e em que etapa estÃ¡.
- **Participante â†’ Apagar dados desta pessoa**: atende a pedidos de exclusÃ£o (LGPD). Nome e foto somem de tudo,
  inclusive dos pÃ³dios, e a pessoa nunca volta sozinha.
- **/privacidade**: pÃ¡gina pÃºblica com a polÃ­tica de privacidade, que a Meta exige.

### Banco de dados

| Tabela | Para quÃª |
|---|---|
| `social_accounts` | Uma arena por rede |
| `followers` | Participantes. Chave = ID da rede, nunca o username |
| `follower_events` | HistÃ³rico de entradas, saÃ­das e mudanÃ§as (preenchido por trigger) |
| `entry_requests` | InscriÃ§Ãµes por comentÃ¡rio (um comentÃ¡rio = no mÃ¡ximo uma inscriÃ§Ã£o) |
| `follower_snapshots` / `_items` | Capturas completas (ex.: arquivo exportado), aplicadas por `apply_follower_snapshot()` |
| `sync_runs` | Toda execuÃ§Ã£o de sincronizaÃ§Ã£o |
| `matches` | Partidas (uma diÃ¡ria por rede e data, seed salva) |
| `match_participants` / `match_results` | Quem jogou e o pÃ³dio (permanente) |
| `render_jobs` | GeraÃ§Ã£o de vÃ­deo (um job por partida) |
| `application_settings` | ConfiguraÃ§Ãµes de cada arena |
| `automation_logs` | Logs, alertas e erros |
| `admin_users` | Quem pode acessar o painel |
| `jobs` / `worker_status` | Fila de tarefas e workers online |
| `instagram_credentials` | Token de acesso (sÃ³ servidor) |
| `instagram_events` | ComentÃ¡rios e mensagens recebidos pelo webhook (com novas tentativas) |

Garantias que o prÃ³prio banco aplica:

- Uma arena nunca enxerga os participantes de outra (chaves estrangeiras compostas).
- Captura incompleta nÃ£o remove ninguÃ©m. Captura que removeria mais de 50% dos ativos Ã© recusada inteira.
- Participante excluÃ­do manualmente (ex.: LGPD) nunca volta sozinho.
- A seed nÃ£o muda depois que a partida comeÃ§a, partida concluÃ­da nÃ£o volta atrÃ¡s e o pÃ³dio nÃ£o pode ser alterado.
- RLS: sÃ³ admins leem. O painel sÃ³ pode alterar as configuraÃ§Ãµes e o status de participantes.

## InstalaÃ§Ã£o local

Requisitos: **Node.js 22+** e um projeto no **Supabase** (o plano gratuito serve).

### 1. DependÃªncias

```powershell
npm install
```

### 2. Criar o projeto no Supabase

1. Crie um projeto em <https://supabase.com/dashboard>.
2. **Authentication â†’ Sign In / Providers â†’ Email**: desative **"Allow new users to sign up"**.
   SÃ³ o script de admin cria contas.
3. **SQL Editor**: rode, **nesta ordem**, o conteÃºdo de cada arquivo de `supabase/migrations/`:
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

   (Com a [Supabase CLI](https://supabase.com/docs/guides/cli) instalada, use `supabase link` e depois `supabase db push`.)

### 3. VariÃ¡veis de ambiente

Copie `.env.example` para `.env` (na raiz) e preencha com os dados de **Project Settings â†’ API**:

| VariÃ¡vel | Onde usar |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL do projeto |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave `anon` / publishable |
| `SUPABASE_SERVICE_ROLE_KEY` | chave `service_role` / secret. **Privada**: nunca vai para o navegador |

### 4. Criar seu usuÃ¡rio administrador

```powershell
npm run admin:create -- --email voce@exemplo.com --password "uma-senha-forte"
```

### 5. Gerar participantes fictÃ­cios (opcional)

Simula 30 dias de entradas e saÃ­das (cerca de 1.800 participantes) para testar o painel:

```powershell
npm run db:seed
```

Para apagar sÃ³ os dados fictÃ­cios (eles tÃªm origem "FictÃ­cio" e IDs `seed_â€¦`):

```powershell
npm run db:seed:reset
```

### 6. Rodar o painel

```powershell
npm run dev
```

Acesse <http://localhost:3000>. O painel Ã© responsivo e funciona no celular.

## Testes

```powershell
npm test
```

SÃ£o 149 testes. Os do banco rodam as **migrations reais** num Postgres em memÃ³ria (PGlite), sem Docker e
sem conta no Supabase. Eles cobrem:

- Instagram: fluxo completo comentÃ¡rio â†’ direct â†’ confirmaÃ§Ã£o, quem nÃ£o segue, webhook repetido, anti-spam de
  24 h, inscriÃ§Ã£o sÃ³ pelo direct, SAIR, troca de foto, reverificaÃ§Ã£o, novas tentativas dos eventos, assinatura do
  webhook, palavra-chave (acentos, #, palavra inteira), apagar dados (LGPD) e o token invisÃ­vel para o painel;
- fila: sem duplicar a tarefa diÃ¡ria, cada tarefa para um Ãºnico worker, nova tentativa com espera crescente,
  desistÃªncia no limite, recuperaÃ§Ã£o de worker que caiu, botÃµes do painel sÃ³ para admin;
- agenda: horÃ¡rio e fuso, partida atrasada (PC ligado depois) atÃ© 12 h, automaÃ§Ã£o desligada;
- registro das partidas, com o motor de verdade: participantes congelados, pÃ³dio igual ao calculado, classificaÃ§Ã£o
  completa, job do vÃ­deo, repetiÃ§Ã£o segura, recusa de participante inativo ou de outra arena, recusa de resultado
  diferente ou incompleto e bloqueio dessas funÃ§Ãµes para o painel;
- carga: a partida com 20.000 participantes no banco (congelar a lista, gravar a classificaÃ§Ã£o inteira e o job
  do vÃ­deo) e o ritmo das partidas com 2, 3, 5, 10, 30, 100 e 1.000 participantes (todas terminam sozinhas, perto
  da duraÃ§Ã£o-alvo);
- motor do jogo: mesma seed = mesmo resultado, seeds diferentes = partidas diferentes, um Ãºnico campeÃ£o e pÃ³dio
  vÃ¡lido, duraÃ§Ã£o perto do alvo, casos com 1, 2 e 3 participantes, 5.000 participantes em tempo hÃ¡bil, precisÃ£o da
  trigonometria prÃ³pria e a trava contra funÃ§Ãµes de `Math` nÃ£o determinÃ­sticas;
- cadastro de seguidores, novos seguidores e unfollows (incluindo o exemplo lucas/ana/pedro/maria da especificaÃ§Ã£o);
- captura incompleta e captura quebrada (nÃ£o remove ninguÃ©m);
- duplicidade (mesmo ID, troca de username, mesmo comentÃ¡rio);
- uma partida diÃ¡ria por data, seed imutÃ¡vel e pÃ³dio permanente;
- isolamento entre arenas;
- RLS: quem nÃ£o Ã© admin nÃ£o vÃª nem altera nada;
- agenda e fuso horÃ¡rio (America/Sao_Paulo) e validaÃ§Ã£o das configuraÃ§Ãµes.

Outros comandos:

```powershell
npm run typecheck
```

```powershell
npm run build
```

## Desempenho

Medido num PC comum (Windows, Chrome do sistema, vÃ­deo de 60 s a 30 q/s). "Total" Ã© o tempo para gerar o MP4:

| Participantes | Antes da Fase 6 | Agora | ObservaÃ§Ã£o |
|---|---|---|---|
| 300 | 75 s | 40 s | |
| 2.000 | 129 s | 60 s | |
| 5.000 | falhava (tempo esgotado) | 75 s | |
| 20.000 | â€” | 132 s (1Âª vez) / 102 s (fotos em cache) | 24 s sÃ³ decodificando fotos no navegador |
| 20.000 (Arena 2.0) | â€” | 61 s | comeÃ§a como "poeira"; sÃ³ baixa as fotos de quem chega aos 3.000 finais |
| 100.000 (Arena 2.0) | â€” | 72 s | idem |

O que mudou:

- **CompressÃ£o dos quadros em paralelo** (workers no navegador): era o gargalo, 27 ms por quadro em fila Ãºnica;
- **Fotos baixadas antes** pelo worker, 48 ao mesmo tempo, com nova tentativa, e **guardadas em cache**: a partida
  do dia seguinte sÃ³ baixa quem Ã© novo (fotos sem uso hÃ¡ 30 dias sÃ£o apagadas);
- **Ãudio montado aos poucos** (antes criava milhares de sons de uma vez: 26 s â†’ 2 s);
- atlas de fotos que se adapta acima de 16 mil participantes;
- **ritmo das arenas pequenas**: com poucos participantes a partida acabava cedo demais (2 pessoas: 4 s de 44).
  Agora os 3 finalistas ficam protegidos atÃ© a reta final e toda arena dura perto do alvo (versÃ£o do motor 1.2.0).

Para medir na sua mÃ¡quina (gera fotos de teste locais, nÃ£o usa o Supabase):

```powershell
npm run perf -- --n 300,2000,5000
```

OpÃ§Ãµes: `--latency 60` (atraso simulado das fotos, ms), `--video 60`, `--fps 30`, `--no-photos`, `--warm` (usa o
cache de fotos). Para ver o ritmo do jogo em vÃ¡rios tamanhos de arena:

```powershell
npx tsx packages/game-engine/scripts/pacing.ts 44 20
```

VariÃ¡veis opcionais no `.env` do worker:

- `AVATAR_CACHE_DIR`: pasta do cache de fotos (padrÃ£o: pasta temporÃ¡ria do sistema). No Docker jÃ¡ vem num volume
  prÃ³prio (`avatar-cache`), que sobrevive a atualizaÃ§Ãµes;
- `RENDER_FRAME_BATCH`: quadros por lote entre o Node e o navegador (padrÃ£o 8).

Servidor (VPS), recomendaÃ§Ã£o (nÃ£o medida num VPS): 2 GB de RAM atÃ© ~5.000 participantes; acima de 10.000, 4â€“8 GB. Sem GPU o Chrome
desenha por software: funciona, mas espere em torno do dobro do tempo dos nÃºmeros acima (nÃ£o medido aqui).

## SeguranÃ§a

- A chave `service_role` sÃ³ existe em `packages/database/src/server.ts` (servidor e scripts). O painel usa a sessÃ£o do admin
  e o banco filtra tudo por RLS.
- O proxy (`apps/web/proxy.ts`) renova a sessÃ£o e manda quem nÃ£o estÃ¡ logado para o login. Cada pÃ¡gina e cada aÃ§Ã£o tambÃ©m
  verifica, no servidor, se o usuÃ¡rio Ã© admin.
- Os vÃ­deos ficam num bucket privado e o painel acessa por URLs assinadas vÃ¡lidas por 1 hora.
- Instagram: login oficial (a senha nunca passa pelo sistema), troca do cÃ³digo pelo token sÃ³ no servidor, proteÃ§Ã£o
  contra CSRF no login (`state`), webhook sÃ³ aceita chamadas assinadas e o token fica fora do alcance do painel.
