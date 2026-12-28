# Instagram: configurar o app da Meta e pedir a aprovação

Este guia leva do zero até a inscrição funcionando com qualquer pessoa:

```
comenta ARENA ──► recebe um direct ──► responde ──► confere se segue ──► entra com foto e nome
```

Tudo usa a **API oficial do Instagram com login unificado** da Meta. O sistema não pede senha e não faz scraping.

> **Atualizado em dezembro de 2026.** Desde o fim de outubro de 2026, apps novos da Meta não podem mais usar o
> "login do Instagram". Eles usam o **login unificado**, que é o que este guia descreve. Se uma tela disser
> "A configuração da API com login do Instagram não está disponível para apps mais recentes", está tudo certo:
> siga em frente pelo login unificado.
>
> Os nomes dos menus mudam de vez em quando no painel da Meta. Se algo estiver com outro nome, procure pela
> palavra-chave entre aspas.

---

## Parte 1: antes de começar

1. **Conta profissional e pública.** No Instagram: Configurações → "Tipo de conta e ferramentas" → mude para
   **Conta profissional** (Criador ou Empresa). Ela precisa ser **pública**: contas privadas não recebem os
   avisos de comentário.
2. **Liberar o acesso às mensagens.** No app do Instagram: Configurações → "Mensagens e respostas aos stories"
   → "Ferramentas conectadas" → ligue **"Permitir acesso a mensagens"**. Sem isso o direct automático não sai.
3. **Painel publicado com https** (Etapa 6 do `COMECE-AQUI.md`). Anote o endereço: ele é o `PANEL_URL`
   (ex.: `https://follower-arena-xyz.vercel.app`).
4. **Banco atualizado.** Rode no SQL Editor do Supabase todas as migrations, até a
   `20261205000009_unified_login.sql`. **Sem a 9, a conexão falha** com o erro `expires_at`.
5. **Portfólio empresarial.** O login unificado só aparece em apps ligados a um portfólio empresarial da Meta.
   Ele é criado junto com o app. Contas do Facebook muito novas precisam esperar algumas horas para conseguir
   criar um.

## Parte 2: criar o app e a configuração do login

1. Entre em **developers.facebook.com** com seu Facebook → **Meus apps → Criar app**.
   - Caso de uso: **"Gerenciar mensagens e conteúdo no Instagram"**.
   - Portfólio empresarial: escolha o seu ou crie um.
   - Nome: algo como "Arena @seu_perfil". Esse nome aparece no login, então evite marcas que não são suas.
2. **Pegue o ID e a chave secreta do app:** no menu da esquerda, **Configurações do app → Básico**.
   - **ID do app** → vai em `INSTAGRAM_APP_ID` (é o mesmo número que aparece no endereço da página).
   - **Chave secreta do app** → clique em **Mostrar** → vai em `INSTAGRAM_APP_SECRET`.
3. **Crie a configuração do login:** **Casos de uso** → "Gerenciar mensagens e conteúdo no Instagram" →
   **Personalizar** → no menu do caso de uso, **"Configuração da API com login unificado"** →
   **1. Configure seu app** → **Criar nova configuração**:
   - **Variação de login:** Geral.
   - **Token de acesso:** Token de acesso do usuário do sistema (SUAT).
   - **Expiração:** **Nunca** (assim o acesso não vence e você não precisa reconectar).
   - **Ativos:** só a **conta do Instagram** (a conta de anúncios não é necessária).
   - **Permissões:** o sistema precisa de `instagram_basic`, `instagram_manage_messages` e
     `instagram_manage_comments`. Para o sistema postar o Reel sozinho, deixe também `instagram_content_publish`.
     Se der para tirar as outras (`ads_management`, `ads_read`), tire. Se não der, pode deixar.
   - Salve. Aparece o **ID da configuração** → vai em `INSTAGRAM_LOGIN_CONFIG_ID`.
4. Ainda nessa tela, em **URL de redirecionamento → Registrar um novo URL de redirecionamento**, cole e salve:
   `https://SEU-PAINEL/api/instagram/callback`
5. Invente uma senha qualquer, sem espaços (ex.: `arena-7f3k9q2m`), e coloque em
   `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`.
6. Coloque as **quatro** variáveis (`INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_LOGIN_CONFIG_ID`,
   `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`) **no `.env` do PC e na Vercel** (Settings → Environment Variables: a chave
   secreta e a senha do webhook como **Secret**, os dois IDs como **Config**). Depois faça **Redeploy** na Vercel.

## Parte 3: webhooks (por onde chegam comentários e mensagens)

1. Na mesma página do login unificado → **3. Configurar webhooks**:
   - **URL de callback:** `https://SEU-PAINEL/api/instagram/webhook`
   - **Token de verificação:** o mesmo valor de `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`.
   - Clique em **Verificar e salvar**. Se der erro, confira se o Redeploy já terminou com as variáveis novas.
2. Na lista de campos, assine **`comments`** e **`messages`**. Confira: os dois têm que aparecer como
   **"Assinado"**. Se aparecer **"Cancelou a assinatura"**, os comentários não chegam (aconteceu com a gente).
3. O botão **Testar** ao lado de cada campo manda um evento de exemplo, de mentira (perfil "ID 0"). Ele aparece
   em **Logs** como "perfil que não está conectado (ID 0)". É normal; não gera direct.

O painel mostra esses endereços prontos para copiar em **Configurações → Conexão com o Instagram → "Dados para o
painel da Meta"**. Quando você conectar a conta (Parte 4), o sistema liga os webhooks do seu perfil sozinho.

## Parte 4: conectar e testar (modo de desenvolvimento)

Enquanto o app não é aprovado, ele fica em **modo de desenvolvimento**: só funciona com contas que têm uma função
no app. Para testar:

1. **Funções do app → Funções → Testadores do Instagram → Adicionar.** Adicione:
   - a sua conta profissional;
   - uma **segunda conta** sua (pessoal), que vai fazer o papel de seguidor.
2. Em cada uma dessas contas, aceite o convite no Instagram: Configurações → "Apps e sites" → **"Convites de
   testador"**. No celular às vezes não aparece; pelo instagram.com no computador costuma funcionar.
3. No painel: **Configurações → Conectar Instagram**. Abre o login da Meta: entre, **selecione o seu perfil do
   Instagram** quando ela pedir e aceite. Ao voltar, aparece **"Conectado"** e "Acesso vale até: Não vence".
4. Com a segunda conta, siga o perfil, comente **ARENA** num post e responda o direct que chegar.
5. No painel, em **Inscrições**, a linha deve passar por "Direct enviado" e depois "Confirmado". A pessoa aparece em
   **Participantes** com foto.

Se nada chegar, veja **Logs** no painel e a tabela "Problemas comuns" no fim deste guia.

## Postar Reels sozinho

Opcional. Precisa da migration `20261227000016_instagram_publish.sql` e do painel e worker atualizados.

1. No painel: **Configurações → Conexão com o Instagram → Reconectar**. Selecione o seu perfil e aceite tudo.
2. Olhe a linha **Postar Reels**:
   - **Liberado:** pronto, pule para o passo 4.
   - **Falta a permissão:** faça o passo 3.
3. Em developers.facebook.com → seu app → **Casos de uso** → "Gerenciar mensagens e conteúdo no Instagram" →
   **Personalizar**:
   - Em **Permissões e recursos**, adicione `instagram_content_publish`.
   - Em **Configuração da API com login unificado**, edite a configuração do login e marque
     `instagram_content_publish`, mantendo as três que já estavam. Salve.
   - Se a Meta não deixar editar, crie uma configuração nova igual (expiração **Nunca**) com as quatro permissões e
     troque o `INSTAGRAM_LOGIN_CONFIG_ID` na Vercel (com Redeploy) e no `.env`.
   - Volte ao painel e clique em **Reconectar** de novo.
4. **Configurações → Agendamento → Postar no Instagram sozinho** → ligue e **Salve**.

Se continuar "Falta a permissão" com tudo marcado, a Meta está exigindo Acesso avançado: peça na Análise do app
(Parte 5) para `instagram_content_publish`.

## Parte 5: pedir a aprovação (Análise do app)

Para funcionar com **qualquer** seguidor, as três permissões precisam de **Acesso avançado**:

| Permissão | Para que o sistema usa |
|---|---|
| `instagram_basic` | Ler a própria conta (nome, ID) e o perfil de quem responde o direct |
| `instagram_manage_comments` | Receber os comentários com a palavra-chave e responder por direct (resposta privada) |
| `instagram_manage_messages` | Receber a resposta da pessoa e mandar a confirmação |

Se a configuração do login pediu `ads_*`, **não peça** Acesso avançado: o sistema não usa. A
`instagram_content_publish` só serve para postar no seu próprio perfil: tente primeiro sem pedir (veja
[Postar Reels sozinho](#postar-reels-sozinho)).

### 5.1 Arrumar a casa (Configurações do app → Básico)

- **URL da política de privacidade:** `https://SEU-PAINEL/privacidade`. Ela já existe. Antes de enviar, preencha
  `NEXT_PUBLIC_INSTAGRAM_HANDLE` e `NEXT_PUBLIC_CONTACT_EMAIL` e leia o texto.
- **Instruções de exclusão de dados:** use a mesma URL. A seção "Como sair e apagar seus dados" explica como pedir:
  mandar SAIR no direct, ou pedir a exclusão completa.
- **Ícone do app** (1024×1024), **categoria** (ex.: "Entretenimento") e **e-mail de contato**.
- **Verificação da empresa** (Painel → "Verificação da empresa"): a Meta exige para o uso em produção. Como pessoa
  física (MEI/CPF), siga o que o painel pedir: documentos, domínio ou telefone.

### 5.2 Gravar os vídeos (um por permissão)

A Meta quer ver a permissão sendo usada do começo ao fim. Grave a tela em inglês ou com legendas, sem cortes no
meio do fluxo, com 1 a 3 min cada. Pode ser o mesmo vídeo para as três, se mostrar tudo:

1. Abrir o painel → Configurações → **Conectar Instagram** → tela de login da Meta → perfil selecionado e
   permissões aceitas → "Conectado". Isso cobre a permissão *basic*.
2. No celular (conta testadora): comentar **ARENA** num post → o direct automático chegando. Isso cobre
   *manage_comments*.
3. Responder o direct → mensagem de confirmação chegando → no painel, a pessoa aparecendo em Inscrições
   ("Confirmado") e em Participantes, com a foto. Isso cobre *manage_messages* e *basic*.
4. Bônus, que ajuda: mandar **SAIR** e mostrar a pessoa saindo da arena.
5. Mostrar um vídeo de partida gerado com as fotos, para deixar claro o propósito.

### 5.3 Textos de justificativa (cole e ajuste)

Os analistas leem em inglês. Sugestões:

**instagram_basic**
> Our app runs a daily animated "arena" game on our own Instagram professional account. Followers who opt in appear
> as balls with their profile picture and username in a video we publish. We use instagram_basic to identify our
> connected account and, only after a user sends us a message, to read that user's username, name, profile picture
> and whether they follow our account (the entry rule). We store a small copy of the profile picture to render the
> video. Users can leave at any time by sending "SAIR" (Portuguese for "leave"), and request deletion as described
> in our privacy policy.

**instagram_manage_comments**
> Users join the game by commenting a keyword (e.g. "ARENA") on our posts. We receive comment webhooks for our own
> media and, when a comment contains the keyword, we send a single private reply to that commenter inviting them to
> confirm by replying. We do not moderate, hide or delete comments, and we only act on comments that contain the
> keyword.

**instagram_manage_messages**
> After the private reply, the user replies in Direct to confirm participation. We receive that message via webhook,
> confirm the entry and reply with a confirmation (or ask them to follow us first). We only send messages inside the
> 24-hour window opened by the user, at most one invitation per user per 24 hours. Any other conversation is ignored
> by the automation and handled by a human in the Instagram inbox. Sending "SAIR" removes the user from the game.

**Instruções para o analista testar** (campo "notas" do envio):
> 1. Comment "ARENA" on any post of @SEU_PERFIL from an Instagram account added as tester. 2. A private reply arrives
> in Direct; reply anything. 3. You receive a confirmation and appear in our admin panel (screencast). The admin panel
> is private; the screencast shows the full flow. Test admin login for the panel: (crie um admin só para a análise e
> apague depois).

### 5.4 Enviar e publicar

1. **Análise do app → Solicitações de permissão**: peça Acesso avançado para as três permissões, anexe os vídeos e
   os textos, e envie.
2. A resposta costuma levar de alguns dias a algumas semanas. Se recusarem, o e-mail diz o motivo (quase sempre:
   vídeo sem mostrar o fluxo inteiro, ou política de privacidade incompleta). Corrija e reenvie.
3. Aprovado: no topo do painel do app, mude de **Desenvolvimento** para **Ao vivo**. Pronto, qualquer seguidor
   já pode entrar.

---

## Regras da Meta que o sistema já respeita

- **Uma resposta privada por comentário**, até **7 dias** depois do comentário.
- Depois que a pessoa responde, dá para mandar mensagens só nas **24 h** seguintes. O sistema responde na hora.
- Os dados do perfil (foto, nome, se segue) só ficam disponíveis **depois que a pessoa manda mensagem**. É por isso
  que o direct pede para responder.
- A foto vem num link que expira em poucos dias. O sistema guarda uma cópia pequena e reconfere aos poucos.
- Anti-spam: quem comenta várias vezes recebe **no máximo um direct a cada 24 h**.
- Conversas normais no direct **não são respondidas** pelo sistema: ele só age em inscrições abertas ou quando a
  mensagem tem a palavra-chave.
- **SAIR** no direct tira a pessoa da arena para sempre, até ela pedir para voltar. Em Participantes, o botão
  "Apagar dados desta pessoa" atende a pedidos de exclusão (LGPD).
- Com a configuração "Expiração: Nunca", o acesso não vence. Se a Meta recusar o acesso (app removido, perfil
  movido para outro portfólio), você recebe um aviso no celular e reconecta em Configurações.
- Uma vez por semana, cada participante é reconferido: quem deixou de seguir fica inativo, e quem voltou a seguir é
  reativado.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Não aparece "Configuração da API com login unificado" | O app não está ligado a um portfólio empresarial |
| "Verificar e salvar" do webhook falha | Deploy sem `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`/`INSTAGRAM_APP_SECRET` (faltou o Redeploy), ou URL errada |
| Erro de "redirect_uri" ao conectar | A URL de redirecionamento não foi registrada na configuração (Parte 2, item 4), ou o `PANEL_URL` está diferente |
| "Nenhum perfil do Instagram foi compartilhado" ao conectar | No login da Meta, o perfil não foi selecionado. Clique em Reconectar e selecione o perfil |
| Comentário não aparece em Inscrições | Conta privada; campo `comments` não assinado; em desenvolvimento, quem comentou não é testador; o comentário não tem a palavra-chave, uma variação dela ("arenaaa") nem um pedido como "eu" ou "quero participar" |
| Inscrição fica em "Falhou" | Veja o erro na linha. "Permitir acesso a mensagens" desligado no Instagram é o mais comum |
| Respondeu o direct e nada aconteceu | Campo `messages` não assinado, ou a pessoa respondeu depois de 30 dias (comente de novo) |
| "Acesso expirado" em Configurações | App removido do portfólio, perfil movido para outro portfólio, ou configuração com validade. Clique em Reconectar |
| Pessoa sem foto na arena | A foto falhou ao baixar. A reverificação semanal tenta de novo; até lá aparece a bolinha com a inicial |
| Parou de chegar tudo de repente | A Meta pediu uma verificação (identidade, empresa) e pausou os avisos. Veja o próximo item |

## Problemas que já enfrentamos

O que aconteceu de verdade na instalação deste projeto (dezembro de 2026), na ordem em que apareceu:

1. **"Registrar um novo URL de redirecionamento": o que colocar?** É o endereço para onde a Meta devolve você
   depois do login. É sempre o endereço do **seu painel na Vercel** seguido de `/api/instagram/callback`, por
   exemplo `https://follower-arena-web-beryl.vercel.app/api/instagram/callback`. Não é o endereço do Instagram nem
   do site da Meta.
2. **`INSTAGRAM_WEBHOOK_VERIFY_TOKEN`: o que é?** Uma senha que **você inventa** (ex.: `arena-7f3k9q2m`). Ela vai
   em três lugares, idêntica: no `.env` do PC, na Vercel (Environment Variables) e no campo **Token de
   verificação** da página de Webhooks da Meta. A Meta só usa para conferir, uma vez, que o endereço é seu.
3. **Portfólio empresarial: lista de contas do Instagram vazia, e a Meta oferece criar "conta de anúncios".** A
   conta de anúncios **não é necessária**. Pule essa parte. Na configuração do login, em **Ativos**, deixe só a
   conta do Instagram. Se a lista estiver vazia, primeiro ligue o perfil ao portfólio: business.facebook.com →
   Configurações → Contas → Contas do Instagram → Adicionar.
4. **Conectou, mas o painel continuou "não conectado" e apareceu `null value in column "expires_at"`.** Faltava
   rodar a migration `20261205000009_unified_login.sql` (o acesso que "não vence" não tem data de validade).
   Rodou a migration → clicou em **Reconectar** → ficou "Conectado · Não vence".
5. **Comentei ARENA e não chegou direct.** Na página de Webhooks da Meta, os campos `comments` e `messages`
   apareciam como **"Cancelou a assinatura"**. Clique no botão de assinar de cada um até aparecer **"Assinado"**.
   Depois disso, funcionou na hora.
6. **Troquei o @ do perfil.** O sistema guarda o **ID** do Instagram, que não muda; só o nome muda. Depois de
   trocar: em Configurações, clique em **Reconectar** (atualiza o @ no painel) e troque
   `NEXT_PUBLIC_INSTAGRAM_HANDLE` na Vercel (+ Redeploy) para a página de privacidade mostrar o @ novo. Atualize
   também as imagens e textos que citam o @ antigo.
7. **Funcionou de manhã e parou de chegar comentário à tarde.** O worker estava online e o endereço do webhook
   respondia normalmente, mas nenhum evento chegava ao banco. Causa: a Meta pediu uma **verificação de identidade**
   da conta de desenvolvedor e, enquanto ela estava pendente, parou de mandar os avisos. Aparece como um alerta no
   topo de developers.facebook.com (ou por e-mail/notificação do Facebook). Depois de concluir a verificação,
   voltou a funcionar sem mexer em nada.
8. **Log "Chegou evento do Instagram para um perfil que não está conectado (ID 0)".** Isso aparece quando você
   clica no botão **Testar** ao lado de um campo, na página de Webhooks da Meta. Ela manda um comentário de exemplo
   de um perfil que não existe (ID 0). É **normal** e mostra que a ligação Meta → painel está funcionando. Para um
   teste de verdade, comente ARENA num post com uma conta real.
9. **O comentário de um amigo específico não chegou.** Se só uma conta falha, pergunte se ela é **privada** (a
   Meta costuma não avisar comentários de contas privadas) ou se o comentário foi ocultado pelo filtro do
   Instagram. Peça para deixar o perfil público por um momento e comentar de novo.

**Como saber onde está o problema** (do mais rápido para o mais lento):

1. Painel → **Logs**: tem "Direct de inscrição enviado para @…"? Então o sistema funcionou.
2. Painel → **Inscrições**: o comentário apareceu? Se apareceu e está "Falhou", o erro está na linha.
3. Se o comentário **nem aparece**: a Meta não avisou. Vercel → projeto → **Logs** → filtre por `webhook`. Sem
   nenhuma linha no horário do comentário = a Meta não enviou (veja os itens 5, 7 e 9). Linha com "assinatura
   inválida" = `INSTAGRAM_APP_SECRET` diferente entre a Vercel e o app da Meta.
