# Comece aqui: colocando a Follower Arena no ar, passo a passo

Este guia é para quem **nunca fez nada disso**. Siga na ordem, uma etapa de cada vez. Cada etapa diz **o que
fazer**, **onde clicar** e **como saber que deu certo**. Se travar em algum ponto, pare ali e me mande uma foto da
tela ou a mensagem de erro.

> Os sites (Supabase, Vercel, Meta) mudam o nome dos botões de vez em quando. Se não achar um botão exatamente
> com o nome daqui, procure algo parecido na mesma área da tela.

---

## O que vamos montar (visão geral)

O sistema tem 4 peças. Pense numa loja:

| Peça | O que é | Onde fica | Custo |
|---|---|---|---|
| **Banco de dados** (Supabase) | O "caderno" onde ficam participantes, partidas e vídeos | Na internet | Grátis |
| **Painel** (Vercel) | O site onde você administra tudo, inclusive pelo celular | Na internet | Grátis |
| **Worker** | O programa que roda a partida e grava o vídeo todo dia | No seu PC | Grátis |
| **App da Meta** | A "autorização" do Instagram para mandar directs e ler comentários | Na Meta | Grátis |

Tempo total: umas **3 a 4 horas** de trabalho, mais a espera da aprovação da Meta (alguns dias).

| Etapa | Tempo |
|---|---|
| 1. Preparar o PC | 15 min |
| 2. Criar o banco no Supabase | 30 min |
| 3. Criar o arquivo de senhas (.env) | 15 min |
| 4. Testar tudo no seu PC | 30 min |
| 5. Guardar o código no GitHub | 20 min |
| 6. Publicar o painel na Vercel | 20 min |
| 7. Criar o app da Meta e ligar o Instagram | 1 h |
| 8. Configurar a arena no painel | 10 min |
| 9. Deixar o worker ligado sozinho | 10 min |
| 10. Avisos no celular (opcional) | 10 min |
| 11. Pedir a aprovação da Meta | 1 h + espera |

**Importante sobre segurança:** durante o guia você vai ver **chaves secretas** (parecem textos enormes e
aleatórios). Elas só podem ir para dois lugares: o arquivo `.env` no seu PC e as configurações da Vercel. Nunca
mande para ninguém, nem para mim, nem cole em conversa, print ou post.

---

## Etapa 1: preparar o PC (15 min)

### 1.1 Onde está o projeto

Tudo acontece dentro da pasta **`follower-arena`**. Ela precisa ficar num lugar definitivo do seu PC (por
exemplo `Documentos\follower-arena`) e **não pode ser apagada nem movida** depois da Etapa 9, porque o worker
roda a partir dela.

### 1.2 Como abrir o PowerShell dentro da pasta do projeto

Você vai digitar comandos várias vezes. Sempre do mesmo jeito:

1. Abra a pasta `follower-arena` no Explorador de Arquivos.
2. Clique na **barra de endereço** lá em cima (onde aparece o caminho da pasta).
3. Apague o que está escrito, digite `powershell` e aperte **Enter**.
4. Abre uma janela azul ou preta. Os comandos deste guia são digitados (ou colados com **botão direito**) nela,
   seguidos de **Enter**.

### 1.3 Conferir os programas

Na janela do PowerShell, rode um comando por vez:

```powershell
node -v
```

Deve aparecer algo como `v22...` ou maior (neste PC já está instalado: v26). Se aparecer erro, instale o
**Node.js LTS** em <https://nodejs.org> (Next, Next, Concluir) e **feche e abra o PowerShell de novo**.

```powershell
ffmpeg -version
```

Deve aparecer um texto começando com `ffmpeg version`. Neste PC já está instalado. Se der erro:

```powershell
winget install Gyan.FFmpeg
```

O **Google Chrome** também precisa estar instalado (neste PC já está).

### 1.4 Instalar o GitHub Desktop

Vai servir na Etapa 5 para guardar o código na internet sem precisar aprender comandos.

1. Baixe em <https://desktop.github.com> e instale.
2. Ainda não precisa abrir.

### 1.5 Instalar as dependências do projeto

No PowerShell, dentro da pasta do projeto:

```powershell
npm install
```

Demora alguns minutos. **Deu certo** se terminar sem a palavra `ERR!` em vermelho (avisos amarelos `WARN` são
normais).

---

## Etapa 2: criar o banco de dados no Supabase (30 min)

### 2.1 Criar a conta e o projeto

1. Entre em <https://supabase.com> → **Start your project** → crie a conta (pode ser com o GitHub ou e-mail).
2. Clique em **New project**.
3. Preencha:
   - **Name:** `follower-arena`
   - **Database Password:** clique em **Generate a password** e guarde num lugar seguro (no gerenciador de senhas,
     por exemplo). Quase nunca vai ser usada, mas guarde.
   - **Region:** **South America (São Paulo)**.
   - Plano: **Free**.
4. Clique em **Create new project** e espere uns 2 minutos até o painel carregar.

### 2.2 Bloquear cadastros de estranhos

O painel só pode ter **você** como usuário.

1. No menu da esquerda: **Authentication** (ícone de pessoas).
2. **Sign In / Providers** (ou "Providers").
3. Desligue **Allow new users to sign up** e clique em **Save**.

### 2.3 Criar as tabelas (rodar as "migrations")

São 13 arquivos com as instruções que montam o banco. Eles estão na pasta do projeto, em
`supabase\migrations`. Rode **um por vez, nesta ordem**:

1. `20261205000001_initial_schema.sql`
2. `20261205000002_storage.sql`
3. `20261205000003_dashboard_functions.sql`
4. `20261205000004_match_pipeline.sql`
5. `20261205000005_job_queue.sql`
6. `20261205000006_instagram.sql`
7. `20261205000007_service_role_grants.sql` (libera o acesso do servidor; sem ele aparece "permission denied")
8. `20261205000008_reset_seed_data.sql` (permite apagar os dados de teste, Etapa 4.5)
9. `20261205000009_unified_login.sql` (login unificado da Meta, Etapa 7)
10. `20261205000010_arena_v2.sql` (Arena 2.0: vida, eventos e até 1 milhão de participantes)
11. `20261206000011_test_and_rerun.sql` (botões "Rodar partida de teste" e "Rodar partida do dia")
12. `20261208000012_public_ranking.sql` (página pública do ranking, Etapa 12)
13. `20261213000013_ranking_views.sql` (quantas pessoas acessam o ranking, Etapa 12)
14. `20261214000014_visual_theme.sql` (tema de Natal: vídeo, ranking e painel)
15. `20261214000015_visual_theme_grant.sql` (permite salvar o tema pelo painel)

> **Já tinha rodado as anteriores?** Rode só as que faltam, na ordem. Rodar de novo uma que já foi dá erro de
> "already exists": não tem problema, é só pular para a próxima.

Para **cada** arquivo:

1. No Supabase, menu da esquerda: **SQL Editor** → botão **+** ou **New query**.
2. No seu PC, clique com o **botão direito** no arquivo → **Abrir com** → **Bloco de Notas**.
3. No Bloco de Notas: **Ctrl+A** (seleciona tudo) e **Ctrl+C** (copia).
4. No Supabase, clique dentro da área de texto do SQL Editor, **Ctrl+V** (cola).
5. Clique em **Run** (ou **Ctrl+Enter**).
6. Se aparecer um aviso dizendo que a consulta tem operações "destrutivas", confirme (**Run this query**). É
   esperado: o arquivo cria e ajusta tabelas.
7. **Deu certo** se aparecer **"Success. No rows returned"** embaixo.
8. Abra uma nova query (botão **+**) para o próximo arquivo. Não cole um arquivo em cima do outro.

Se algum der erro em vermelho, **pare** e me mande o texto do erro e o nome do arquivo.

### 2.4 Pegar os 3 dados de conexão

Você vai precisar deles na Etapa 3. Deixe esta aba aberta.

1. Menu da esquerda, lá embaixo: **Project Settings** (engrenagem).
2. **Data API** (ou o botão **Connect** no topo): copie a **Project URL**. Parece com
   `https://abcdefghijk.supabase.co`.
3. **API Keys**: aqui há duas chaves que importam:
   - **anon / publishable**: chave **pública** (começa com `eyJ...` ou `sb_publishable_...`).
   - **service_role / secret**: chave **secreta** (começa com `eyJ...` ou `sb_secret_...`). Às vezes precisa
     clicar em **Reveal** para ver. Se a tela mostrar abas, as duas formas funcionam (aba nova ou
     **Legacy API keys**).

**Conferindo:** em **Table Editor** (menu da esquerda) devem aparecer tabelas como `followers`, `matches`,
`instagram_events`.

---

## Etapa 3: criar o arquivo de senhas `.env` (15 min)

O `.env` é um arquivo de texto com as chaves. Ele **nunca** sai do seu PC (o projeto já está configurado para
não enviá-lo ao GitHub).

1. No PowerShell, dentro da pasta do projeto:

   ```powershell
   Copy-Item .env.example .env
   ```

   ```powershell
   notepad .env
   ```

2. Abre o Bloco de Notas. Preencha **depois do `=`**, sem espaços e sem aspas:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://abcdefghijk.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=(cole a chave anon/publishable)
   SUPABASE_SERVICE_ROLE_KEY=(cole a chave service_role/secret)
   ```

3. As linhas `INSTAGRAM_...` ficam **vazias por enquanto** (Etapa 7).
4. **Ctrl+S** para salvar e feche.

> Linhas que começam com `#` são comentários: o sistema ignora. Para "ativar" uma linha dessas, apague o `#` do
> começo.

---

## Etapa 4: testar tudo no seu PC (30 min)

### 4.1 Criar o seu usuário do painel

No PowerShell (troque pelo seu e-mail e por uma senha forte **que só você sabe**):

```powershell
npm run admin:create -- --email seu-email@exemplo.com --password "SuaSenhaForte123!"
```

**Deu certo** se aparecer uma mensagem de usuário criado. Dica: depois de rodar, feche e abra o PowerShell, para
a senha não ficar no histórico da tela.

### 4.2 Abrir o painel no seu PC

```powershell
npm run dev
```

Espere aparecer `Ready` e abra <http://localhost:3000> no navegador. Entre com o e-mail e a senha do passo
anterior. **Deu certo** se aparecer o Dashboard roxo/azul.

Deixe essa janela do PowerShell aberta (se fechar, o painel local para).

### 4.3 Criar participantes de mentira (para testar)

Abra **outra** janela do PowerShell na pasta do projeto (mesmo jeito da 1.2) e rode:

```powershell
npm run db:seed
```

Cria uns 1.800 participantes fictícios. Atualize o painel: o Dashboard e **Participantes** agora têm gente.

### 4.4 Gerar um vídeo de teste

Na segunda janela:

```powershell
npm run worker
```

Deixe rodando. No painel, **Dashboard** → deve aparecer **Worker online**. Clique em **Rodar partida de teste**.
Em alguns minutos o vídeo aparece (link **Ver último teste** no Dashboard, ou em **Vídeos**). Assista: se a
partida e o pódio aparecem, **está tudo certo**.

### 4.5 Limpar os dados de teste

Pare o worker (na janela dele, **Ctrl+C**) e rode:

```powershell
npm run db:seed:reset
```

Remove os participantes fictícios e as partidas de teste (com os vídeos delas). Partidas com participantes reais nunca são apagadas. Pode fechar as duas janelas do PowerShell.

---

## Etapa 5: guardar o código no GitHub (20 min)

A Vercel (Etapa 6) publica o painel a partir do GitHub. O repositório vai ser **privado**: só você vê.

1. Crie uma conta em <https://github.com> (se ainda não tiver).
2. Abra o **GitHub Desktop** e entre com essa conta (**Sign in to GitHub.com**).
3. Menu **File → Add local repository** → **Choose...** → selecione a pasta `follower-arena`.
4. Vai aparecer "this directory does not appear to be a Git repository". Clique no link **create a
   repository** → **Create repository** (pode deixar tudo como está).
5. **Conferência de segurança:** na lista de arquivos à esquerda **não pode aparecer `.env`** (só
   `.env.example`). Se aparecer `.env`, pare e me avise.
6. No campo **Summary** (embaixo, à esquerda) escreva `primeira versão` e clique em **Commit to main**.
7. Clique em **Publish repository** (no topo).
   - Deixe **marcado "Keep this code private"**.
   - Clique em **Publish repository**.

**Deu certo** se, em <https://github.com>, aparecer o repositório `follower-arena` com um cadeado (privado).

> Sempre que eu mudar algo no código daqui para frente: abra o GitHub Desktop, escreva um resumo, **Commit to
> main** e **Push origin**. A Vercel atualiza o painel sozinha.

---

## Etapa 6: publicar o painel na Vercel (20 min)

1. Entre em <https://vercel.com> → **Sign Up** → **Continue with GitHub**. Escolha o plano **Hobby** (grátis).
   Obs.: o plano grátis é para uso pessoal e não comercial. Se a arena virar algo comercial (patrocínio, venda),
   a Vercel pede o plano Pro.
2. **Add New… → Project**. Na lista, ache `follower-arena` → **Import**. (Se não aparecer, clique em
   **Adjust GitHub App Permissions** e libere o repositório.)
3. Na tela de configuração:
   - **Root Directory:** clique em **Edit** → escolha **`apps/web`** → **Continue**.
   - **Framework Preset:** deve aparecer **Next.js** sozinho.
   - Abra **Environment Variables** e adicione uma por uma (**Key** = nome, **Value** = o mesmo valor do seu
     `.env`):
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY`
4. Clique em **Deploy** e espere uns 3 minutos. (Se falhar com "you're trying to use TypeScript but do not have
   the required package(s) installed": isso já foi corrigido no código. Confira se o GitHub tem a versão mais
   nova e faça **Redeploy**.)
5. **Deu certo** se aparecer "Congratulations" com uma imagem do site. Clique em **Continue to Dashboard** e
   copie o endereço em **Domains** (algo como `https://follower-arena-abc.vercel.app`). **Esse é o seu
   `PANEL_URL`.**
6. Abra esse endereço e entre com seu e-mail e senha. Abra também `SEU-ENDEREÇO/privacidade`: deve mostrar a
   política de privacidade (a Meta exige essa página).
7. Coloque o endereço no `.env` do PC: `notepad .env`, ache a linha `# PANEL_URL=...`, **apague o `#`** e
   troque pelo seu endereço (sem `/` no final). **Apague também o texto que vem depois do endereço**
   (`(os avisos trazem o link da partida)`): a linha tem que terminar no endereço:

   ```
   PANEL_URL=https://follower-arena-abc.vercel.app
   ```

8. Na Vercel: **Settings → Environment Variables** → adicione também `PANEL_URL` com o mesmo valor.
   Opcional, para a página de privacidade: `NEXT_PUBLIC_INSTAGRAM_HANDLE` (seu @ sem o arroba) e
   `NEXT_PUBLIC_CONTACT_EMAIL` (e-mail de contato).

> Toda vez que mudar uma variável na Vercel, ela só vale depois de um novo deploy: **Deployments** → nos `⋯` do
> deploy mais recente → **Redeploy**.

---

## Etapa 7: criar o app da Meta e ligar o Instagram (1 h)

O guia detalhado é o arquivo [`instagram-meta.md`](instagram-meta.md) (na mesma pasta deste). Siga as
**Partes 1 a 4** dele. Abaixo vai a ordem exata, com os pontos onde as pessoas mais erram:

1. **Parte 1 (no celular, no Instagram):**
   - Conta **profissional** (Criador ou Empresa) e **pública**.
   - Configurações → Mensagens e respostas aos stories → Ferramentas conectadas → **Permitir acesso a
     mensagens** ligado.
2. **Parte 2 (em developers.facebook.com):** a Meta agora usa o **login unificado** (se aparecer "a configuração
   da API com login do Instagram não está disponível para apps mais recentes", é normal). Você vai anotar **3
   valores**:
   - **ID do app** e **Chave secreta do app**: em **Configurações do app → Básico**;
   - **ID da configuração**: aparece depois que você cria a configuração do login (Parte 2, item 3 do guia da
     Meta; escolha **Expiração: Nunca**).
   - Se a Meta oferecer criar uma **conta de anúncios** ou a lista de contas do Instagram vier vazia: a conta de
     anúncios **não é necessária**. Ligue o perfil ao portfólio em business.facebook.com → Configurações →
     Contas → Contas do Instagram → Adicionar, e na configuração do login deixe só a conta do Instagram em
     **Ativos**.
3. Na mesma tela da configuração, registre a **URL de redirecionamento**. É o endereço do **seu painel na
   Vercel** + `/api/instagram/callback`, por exemplo:
   `https://follower-arena-web-beryl.vercel.app/api/instagram/callback`
4. **Invente** a senha do webhook (`INSTAGRAM_WEBHOOK_VERIFY_TOKEN`): qualquer texto sem espaços, por exemplo
   `arena-7f3k9q2m`. Ela não vem de lugar nenhum: você cria e cola igualzinha no `.env`, na Vercel e no campo
   **Token de verificação** da Meta.
5. Coloque os 4 valores **em dois lugares**:
   - no `.env` do PC (`notepad .env`):

     ```
     INSTAGRAM_APP_ID=(ID do app)
     INSTAGRAM_APP_SECRET=(chave secreta do app)
     INSTAGRAM_LOGIN_CONFIG_ID=(ID da configuração)
     INSTAGRAM_WEBHOOK_VERIFY_TOKEN=arena-7f3k9q2m
     ```

   - na Vercel, em **Settings → Environment Variables**, com os mesmos nomes (a chave secreta e a senha do
     webhook como **Secret**; os dois IDs como **Config**).
6. **Faça o Redeploy na Vercel** (veja o quadro no fim da Etapa 6). **Sem isso o passo seguinte falha.**
7. **Parte 3 (webhooks):** na mesma página do login unificado, item **3. Configurar webhooks**: URL
   `https://SEU-PAINEL/api/instagram/webhook` + a senha inventada → **Verificar e salvar** → assine `comments`
   e `messages`. **Confira que os dois aparecem como "Assinado"**: se aparecer "Cancelou a assinatura", os
   comentários não chegam (foi o que aconteceu com a gente da primeira vez). No seu painel, em **Configurações → Conexão com o Instagram → "Dados para o painel da Meta"**,
   esses endereços aparecem prontos para copiar.
8. **Parte 4 (teste):** adicione você e uma **segunda conta sua** como testadores, aceite os convites, clique em
   **Conectar Instagram** no painel e faça o teste: com a segunda conta, siga o perfil, comente **ARENA** num
   post e responda o direct.

**Deu certo** se em **Inscrições** a linha passar para **Confirmado** e a pessoa aparecer em **Participantes**
com foto.

> Até a Meta aprovar o app (Etapa 11), **só as contas de teste** conseguem participar. Isso é normal.

> **Fique de olho em avisos da Meta.** Se aparecer um alerta no topo de developers.facebook.com pedindo
> **verificação de identidade** (ou da empresa), resolva logo: enquanto estiver pendente, a Meta para de mandar
> os comentários e ninguém recebe direct, mesmo com tudo certo no painel e no worker.

---

## Etapa 8: configurar a arena no painel (10 min)

No painel publicado, abra **Configurações** e revise:

1. **Palavra-chave do comentário:** `ARENA` (ou a que preferir).
2. **Textos dos directs:** o automático, a confirmação e o de "ainda não segue". Escreva do seu jeito.
3. **Horário da partida** (ex.: `20:00`) e **Fuso horário** `America/Sao_Paulo`.
4. **Duração do vídeo**, obstáculos, velocidade e som: pode deixar o padrão no começo.
5. Textos do vídeo (introdução, campeão, encerramento): a prévia mostra como fica.
6. Ligue **Automação ligada** e clique em **Salvar**.

---

## Etapa 9: deixar o worker ligado sozinho (10 min)

O worker é quem roda a partida no horário e grava o vídeo. Ele precisa estar rodando no horário da partida.
Este comando cria uma tarefa do Windows que liga o worker sozinho quando você entra no PC (e religa se ele
cair). No PowerShell, na pasta do projeto:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-worker.ps1 -AcordarAs 19:50
```

- Troque `19:50` por **uns 10 minutos antes** do horário da partida. Isso acorda o PC se ele estiver em
  **suspensão** (não funciona com o PC **desligado**: aí a partida roda quando você ligar, até 12 h depois).
- Para o "acordar" funcionar: Painel de Controle → Opções de Energia → **Alterar configurações do plano** →
  **Alterar configurações de energia avançadas** → **Suspender** → **Permitir temporizadores de ativação** →
  **Ativar**.

**Deu certo** se o Dashboard do painel mostrar **Worker online** (pode levar 1 minuto).

Para desinstalar um dia:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\remover-worker.ps1
```

> Quer que funcione mesmo com o PC desligado? Dá para usar um servidor na nuvem (VPS, uns R$ 30–60/mês). O
> README explica ("Opção B"); quando quiser, eu te guio nisso.

---

## Etapa 10: avisos no celular pelo Telegram (opcional, 10 min)

Quando a partida termina, o robô te manda **o próprio vídeo** (com o pódio escrito embaixo), pronto para
baixar e postar no Instagram. Se algo der errado, chega "⚠️ falhou".

> Vídeos acima de 50 MB o Telegram não deixa robô enviar: nesse caso chega um link para baixar (vale 7 dias).
> O vídeo de teste também chega, marcado como "🧪 TESTE".
>
> Logo depois do vídeo chega a **legenda pronta para o post**, com o pódio e o "comente ARENA". No Telegram,
> segure o dedo na mensagem → **Copiar**, e cole na legenda do Instagram.

1. No Telegram, procure **@BotFather** → envie `/newbot` → escolha um nome e um usuário terminado em `bot`.
2. Ele responde com um **token** (algo como `123456:ABC...`). Guarde.
3. Abra uma conversa com o **seu bot novo**, toque em **Iniciar** e mande qualquer mensagem (ex.: "oi").
   **É normal ele não responder nada**: o robô só envia os avisos, não conversa.
4. No `.env` (`notepad .env`), adicione a linha do token (sem `#` na frente) e salve:

   ```
   TELEGRAM_BOT_TOKEN=123456:ABC...
   ```

5. No PowerShell, na pasta do projeto, rode `npm run telegram`. Ele confere o token e mostra uma linha como
   `TELEGRAM_CHAT_ID=987654321`. Copie essa linha para o `.env`, salve e rode `npm run telegram` de novo: chega
   "✅ avisos ligados!" no seu Telegram.

   > Não precisa abrir nenhum endereço no navegador. (Se tentar o `api.telegram.org/bot.../getUpdates` e der
   > "Not Found", é porque o token ficou errado no endereço: faltou o `bot` antes dele, sobrou espaço ou os `< >`.)

6. Feche a janela do worker e abra de novo (`npm run worker`), ou reinicie o PC, para ele ler o arquivo novo.
   Na primeira linha ele mostra `Avisos no celular: telegram`. Se mostrar "desligados", o `.env` não foi salvo
   ou ainda tem `#` na frente das linhas.
7. Teste: no painel, clique em **Rodar partida de teste**. Quando terminar, o vídeo chega no Telegram.

> ⚠️ O token do robô é uma senha: não mande print dele para ninguém. Se vazar, no @BotFather use `/revoke`.

---

## Etapa 11: pedir a aprovação da Meta (1 h + alguns dias de espera)

Siga a **Parte 5** de [`instagram-meta.md`](instagram-meta.md): ela tem o roteiro dos vídeos que a Meta pede
e os textos em inglês prontos para colar. Depois de aprovado, mude o app para **Ao vivo** (Live) e qualquer
pessoa pode participar.

Se a Meta recusar, copie a mensagem de recusa e me mande: eu ajusto o que for preciso.

---

## Etapa 12: página pública do ranking (5 min)

Os seguidores podem ver, **sem login**, o resultado da última partida, procurar o próprio @, ver as partidas
anteriores e os maiores campeões. O endereço é o do seu painel com `/ranking` no fim, por exemplo:

```
https://follower-arena-web-beryl.vercel.app/ranking
```

1. Rode a migration `20261208000012_public_ranking.sql` no SQL Editor do Supabase (como na Etapa 2.3).
2. Mande o código para o GitHub (veja "Quando eu mudar o código", mais abaixo). A Vercel publica sozinha.
3. Abra o endereço numa aba anônima do navegador para conferir que abre sem login.
4. Coloque o link na bio do Instagram (Editar perfil → Links).

O que aparece lá:

- Só partidas **do dia** já **concluídas** (com o vídeo pronto). Partidas de teste e partidas em andamento
  nunca aparecem.
- Posição, @ e foto de cada participante, como saiu e quanto tempo durou. Nas partidas gigantes (mais de
  20.000), aparecem os 1.000 primeiros.
- Quem pediu para sair da arena aparece como "Participante removido", sem @ e sem foto.
- O painel continua exigindo login: a página pública não lê nada além disso.

**Quantas pessoas acessam:** rode também a migration `20261213000013_ranking_views.sql`. No painel, o menu
**Acessos ao ranking** mostra visitantes por dia, buscas pelo @, de onde vieram (Instagram, link direto...) e
se usam celular ou computador. Não usa cookie nem guarda IP. Os números começam a contar depois que a migration
for rodada e o código publicado.

**Tema visual:** rode as migrations `20261214000014_visual_theme.sql` e `20261214000015_visual_theme_grant.sql`. Em **Configurações → Jogo → Tema visual**
há só duas opções, e elas valem para **tudo** (vídeo, som, página do ranking e painel):

- **Normal** (padrão): tudo como sempre foi.
- **Tema da época**: troca sozinho pela data. **Natal** até 25/12, **Ano Novo** (branco e dourado) de 26/12 a
  02/01/2027. Fora dessas datas, volta ao visual normal sem você mexer em nada.

No vídeo de Natal: fundo vermelho, neve, luzinhas, parede de bengala, estrela no lugar do espinho, presente no
lugar do coração, bola de árvore explosiva no lugar da bomba e gorro no campeão. O som também muda:
sininhos e guizos, "Jingle Bells" baixinho durante a batalha e o refrão no pódio. A partida em si (quem
ganha) não muda nada. Cada partida guarda o tema com que foi criada: refazer o vídeo depois mantém o visual
(enquanto aquele tema ainda existir no código). Para ver um teste sem banco: `npm run video:demo -- --theme natal` (ou `anonovo`).

> Se a página mostrar "O ranking está indisponível agora", a migration 12 ainda não foi rodada.

---

## A rotina do dia a dia (depois de tudo pronto)

1. As pessoas comentam **ARENA** nos seus posts e entram sozinhas.
2. No horário, o worker roda a partida e grava o vídeo. Se configurou o Telegram, chega o aviso.
3. Abra o painel (pelo celular mesmo) → **Vídeos** → baixe o vídeo do dia e poste como Reels.
4. De vez em quando, olhe **Logs** e o Dashboard para ver se está tudo verde.

### Os dois botões do Dashboard

| Botão | Para quê | O que acontece se apertar de novo |
|---|---|---|
| **Rodar partida de teste** | Ver como o vídeo está ficando (depois de mudar configurações, por exemplo). Dá para assistir e baixar | O teste novo **apaga o anterior** (resultado e vídeo). Nunca acumula. O teste não conta como partida do dia nem aparece nos vencedores |
| **Rodar partida do dia** | Rodar a partida **oficial** de hoje agora, sem esperar o horário. Ela vale como a do dia: no horário, o worker não roda outra | O botão vira **"Rodar partida do dia de novo"** e pergunta: *"Você já rodou a partida do dia hoje. Se rodar novamente, vai sobrescrever os dados dos atuais ganhadores e o vídeo anterior. Deseja prosseguir?"* Se confirmar, os ganhadores e o vídeo anteriores são apagados e uma nova partida é sorteada |

Só roda uma partida por vez: se uma estiver na fila ou rodando, espere ela terminar.

### Quando eu mudar o código (atualizar o sistema)

1. Se houver **migration nova** em `supabase\migrations`, rode no SQL Editor do Supabase (como na Etapa 2.3)
   **antes** do resto.
2. No PowerShell, na pasta do projeto, um comando por vez:

   ```powershell
   git add -A
   ```

   ```powershell
   git commit -m "descreva a mudança"
   ```

   ```powershell
   git push
   ```

   A Vercel publica o painel novo sozinha (acompanhe em **Deployments**: tem que ficar **Ready**).
3. **Reinicie o worker** para ele usar o código novo: feche a janela dele e rode `npm run worker` de novo (ou
   reinicie o PC, se instalou a tarefa da Etapa 9).

---

## Problemas comuns

| O que aconteceu | O que fazer |
|---|---|
| `npm` ou `node` "não é reconhecido" | Instale o Node.js (Etapa 1.3) e **abra um PowerShell novo** |
| Erro em vermelho no SQL Editor | Confira se rodou os arquivos **na ordem** e um por query. Mande o erro para mim |
| Não consigo entrar no painel | Confira e-mail/senha. Se esqueceu, rode o `admin:create` de novo com outro e-mail |
| Painel na Vercel dá erro 500 | As 3 variáveis do Supabase estão na Vercel? Depois de adicionar, fez **Redeploy**? |
| Meta diz que não conseguiu verificar o webhook | As variáveis `INSTAGRAM_...` estão na Vercel **e** foi feito Redeploy? A senha é exatamente igual nos dois lugares? |
| Comentei ARENA e não chegou direct | A conta que comentou é testadora (antes da aprovação)? "Permitir acesso a mensagens" está ligado? `comments` e `messages` estão **"Assinado"** nos Webhooks da Meta? Veja **Logs** no painel |
| Ao conectar o Instagram: erro `expires_at` e o painel não muda para "Conectado" | Faltou rodar a migration 9 (`20261205000009_unified_login.sql`). Rode e clique em **Reconectar** |
| Funcionava e parou de chegar comentário de repente | Veja se a Meta pediu **verificação de identidade** (alerta no topo de developers.facebook.com). Enquanto estiver pendente, ela não manda os comentários |
| Logs: "evento para um perfil que não está conectado (ID 0)" | Foi o botão **Testar** da página de Webhooks da Meta (evento de exemplo, de mentira). É normal |
| Só o comentário de uma pessoa não chega | A conta dela pode ser **privada**, ou o Instagram ocultou o comentário. Peça para deixar público e comentar de novo |
| Troquei o @ do perfil | Clique em **Reconectar** em Configurações e troque `NEXT_PUBLIC_INSTAGRAM_HANDLE` na Vercel (+ Redeploy) |
| Botão de partida diz "já existe uma partida na fila" | Já tem uma rodando: espere terminar (o Dashboard mostra o andamento) |
| Deploy da Vercel falha com "TypeScript ... required package(s)" | Já corrigido no código: confira se o GitHub está atualizado e faça Redeploy |
| Dashboard mostra "Worker offline" | O PC está ligado e você entrou no Windows? Veja o arquivo `logs\worker.log` na pasta do projeto |
| Vídeo não foi gerado | Veja **Logs**. Na partida, use **Gerar vídeo de novo** |

Para qualquer outro erro: **copie o texto do erro** (ou tire um print) e me mande, dizendo em qual etapa estava.
Só tome cuidado para o print **não mostrar nenhuma chave secreta**.
