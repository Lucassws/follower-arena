# Instagram: configurar o app da Meta e pedir a aprovação

Este guia leva do zero até a inscrição funcionando com qualquer pessoa:

```
comenta ARENA ──► recebe um direct ──► responde ──► confere se segue ──► entra com foto e nome
```

Tudo usa a **API oficial do Instagram (com login do Instagram)**. O sistema não pede senha e não faz scraping.

> Os nomes dos menus mudam de vez em quando no painel da Meta. Se algo estiver com outro nome, procure pela
> palavra-chave entre aspas.

---

## Parte 1: antes de começar

1. **Conta profissional e pública.** No Instagram: Configurações → "Tipo de conta e ferramentas" → mude para
   **Conta profissional** (Criador ou Empresa). Ela precisa ser **pública**: contas privadas não recebem os
   avisos de comentário.
2. **Liberar o acesso às mensagens.** No app do Instagram: Configurações → "Mensagens e respostas aos stories"
   → "Ferramentas conectadas" → ligue **"Permitir acesso a mensagens"**. Sem isso o direct automático não sai.
3. **Painel publicado com https.** A Meta só fala com endereços públicos, então `localhost` não serve. Publique o
   painel (`apps/web`), por exemplo na Vercel, com as mesmas variáveis do `.env`. Anote o endereço, que vai ser o
   `PANEL_URL` (ex.: `https://arena-painel.vercel.app`).
4. **Banco atualizado.** Rode a migration `20261205000006_instagram.sql` no SQL Editor do Supabase.

## Parte 2: criar o app na Meta

1. Entre em **developers.facebook.com** com seu Facebook. Na primeira vez, clique em "Começar" para virar
   desenvolvedor.
2. **Meus apps → Criar app.**
   - Caso de uso: **"Gerenciar mensagens e conteúdo no Instagram"** (API do Instagram).
   - Tipo: **Empresa**.
   - Nome: algo como "Arena @seu_perfil". Esse nome aparece para quem faz login, então evite nomes de marcas que
     não são suas.
3. No app criado, abra **"Configuração da API com login do Instagram"**:
   - Copie o **ID do app do Instagram** para `INSTAGRAM_APP_ID` e a **chave secreta do app do Instagram** para
     `INSTAGRAM_APP_SECRET`. São os dados do *Instagram*, não os do app do Facebook que aparecem no topo.
   - Em **"Configurar o login comercial do Instagram"**, adicione a URL de redirecionamento:
     `https://SEU-PAINEL/api/instagram/callback`
4. Invente uma senha qualquer (ex.: `arena-7f3k9q2m`) e coloque em `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`.
5. Preencha `PANEL_URL` e coloque as quatro variáveis **também na hospedagem do painel** (na Vercel: Settings →
   Environment Variables), depois faça um novo deploy.

## Parte 3: webhooks (por onde chegam comentários e mensagens)

1. Ainda em "Configuração da API com login do Instagram" → **"Configurar webhooks"**:
   - URL de callback: `https://SEU-PAINEL/api/instagram/webhook`
   - Token de verificação: o mesmo valor de `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`.
   - Clique em **Verificar e salvar**. Se der erro, confira se o deploy já tem as variáveis.
2. Na lista de campos, assine **`comments`** e **`messages`**.

O painel mostra esses dados em **Configurações → Conexão com o Instagram → "Dados para o painel da Meta"**.

## Parte 4: conectar e testar (modo de desenvolvimento)

Enquanto o app não é aprovado, ele fica em **modo de desenvolvimento**: só funciona com contas que têm uma função
no app. Para testar:

1. **Funções do app → Funções → Testadores do Instagram → Adicionar.** Adicione:
   - a sua conta profissional;
   - uma **segunda conta** sua (pessoal), que vai fazer o papel de seguidor.
2. Em cada uma dessas contas, aceite o convite no Instagram: Configurações → "Apps e sites" → **"Convites de
   testador"**. No celular às vezes não aparece; pelo instagram.com no computador costuma funcionar.
3. No painel: **Configurações → Conectar Instagram** → faça login com a conta profissional e aceite as
   permissões. Ao voltar, aparece "Conectado" com a data em que o acesso vence. Ele se renova sozinho pelo worker.
4. Com a segunda conta, siga o perfil, comente **ARENA** num post e responda o direct que chegar.
5. No painel, em **Inscrições**, a linha deve passar por "Direct enviado" e depois "Confirmado". A pessoa aparece em
   **Participantes** com foto.

Se nada chegar, veja **Logs** no painel e a tabela "Problemas comuns" no fim deste guia.

## Parte 5: pedir a aprovação (Análise do app)

Para funcionar com **qualquer** seguidor, as três permissões precisam de **Acesso avançado**:

| Permissão | Para que o sistema usa |
|---|---|
| `instagram_business_basic` | Ler a própria conta (nome, ID) e o perfil de quem responde o direct |
| `instagram_business_manage_comments` | Receber os comentários com a palavra-chave e responder por direct (resposta privada) |
| `instagram_business_manage_messages` | Receber a resposta da pessoa e mandar a confirmação |

### 5.1 Arrumar a casa (Configurações do app → Básico)

- **URL da política de privacidade:** `https://SEU-PAINEL/privacidade`. Ela já existe. Antes de enviar, preencha
  `NEXT_PUBLIC_INSTAGRAM_HANDLE` e `NEXT_PUBLIC_CONTACT_EMAIL` e leia o texto.
- **Instruções de exclusão de dados:** use a mesma URL. A seção "Como sair e apagar seus dados" explica como pedir:
  mandar SAIR no direct, ou pedir a exclusão completa.
- **Ícone do app** (1024×1024), **categoria** (ex.: "Entretenimento") e **e-mail de contato**.
- **Verificação da empresa** (Configurações → Verificação): a Meta costuma exigir antes de liberar o Acesso
  avançado. Como pessoa física (MEI/CPF), siga o que o painel pedir: documentos, domínio ou telefone.

### 5.2 Gravar os vídeos (um por permissão)

A Meta quer ver a permissão sendo usada do começo ao fim. Grave a tela em inglês ou com legendas, sem cortes no
meio do fluxo, com 1 a 3 min cada. Pode ser o mesmo vídeo para as três, se mostrar tudo:

1. Abrir o painel → Configurações → **Conectar Instagram** → tela de login da Meta → permissões aceitas →
   "Conectado". Isso cobre a permissão *basic*.
2. No celular (conta testadora): comentar **ARENA** num post → o direct automático chegando. Isso cobre
   *manage_comments*.
3. Responder o direct → mensagem de confirmação chegando → no painel, a pessoa aparecendo em Inscrições
   ("Confirmado") e em Participantes, com a foto. Isso cobre *manage_messages* e *basic*.
4. Bônus, que ajuda: mandar **SAIR** e mostrar a pessoa saindo da arena.
5. Mostrar um vídeo de partida gerado com as fotos, para deixar claro o propósito.

### 5.3 Textos de justificativa (cole e ajuste)

Os analistas leem em inglês. Sugestões:

**instagram_business_basic**
> Our app runs a daily animated "arena" game on our own Instagram professional account. Followers who opt in appear
> as balls with their profile picture and username in a video we publish. We use instagram_business_basic to
> identify our connected account and, only after a user sends us a message, to read that user's username, name,
> profile picture and whether they follow our account (the entry rule). We store a small copy of the profile picture
> to render the video. Users can leave at any time by sending "SAIR" (Portuguese for "leave"), and request deletion
> as described in our privacy policy.

**instagram_business_manage_comments**
> Users join the game by commenting a keyword (e.g. "ARENA") on our posts. We receive comment webhooks for our own
> media and, when a comment contains the keyword, we send a single private reply to that commenter inviting them to
> confirm by replying. We do not moderate, hide or delete comments, and we only act on comments that contain the
> keyword.

**instagram_business_manage_messages**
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
- O acesso vale 60 dias e o worker renova sozinho. Se vencer, você recebe um aviso no celular e reconecta em
  Configurações.
- Uma vez por semana, cada participante é reconferido: quem deixou de seguir fica inativo, e quem voltou a seguir é
  reativado.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| "Verificar e salvar" do webhook falha | Deploy sem `INSTAGRAM_WEBHOOK_VERIFY_TOKEN`/`INSTAGRAM_APP_SECRET`, ou URL errada |
| Comentário não aparece em Inscrições | Conta privada; campo `comments` não assinado; em desenvolvimento, quem comentou não é testador; o comentário não tem a palavra exata |
| Inscrição fica em "Falhou" | Veja o erro na linha. "Permitir acesso a mensagens" desligado no Instagram é o mais comum |
| Respondeu o direct e nada aconteceu | Campo `messages` não assinado, ou a pessoa respondeu depois de 30 dias (comente de novo) |
| "Acesso expirado" em Configurações | Senha do Instagram trocada ou app removido nas configurações da conta. Clique em Reconectar |
| Pessoa sem foto na arena | A foto falhou ao baixar. A reverificação semanal tenta de novo; até lá aparece a bolinha com a inicial |
