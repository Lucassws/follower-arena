# Cronograma de melhorias (sugestão)

Ideia: **uma novidade visível por semana**, sempre no mesmo dia (ex.: domingo), com um post "Atualização 2.x"
no feed. Cada item abaixo cabe em uma semana. A ordem pode mudar: o painel **Acessos ao ranking** e os
comentários mostram o que o público mais curte.

## Dezembro: aproveitar as festas

| Quando | Atualização | O que muda para quem joga |
|---|---|---|
| até 25/12 | **2.1 Arena de Natal** ✅ no ar | Neve, gorro no campeão, presente, bola-bomba, Jingle Bells. |
| 26/12 a 02/01 | **2.2 Arena de Ano Novo** ✅ pronta | Branco e dourado no jogo, no ranking e no painel: fogos, rojão, taça, relógio, chapéu de festa e a música da virada. Entra e sai sozinha pela data. |

### Comandos no direct (aprovado, fazer durante a Arena de Ano Novo)

| Comando | O que a pessoa recebe | Quando |
|---|---|---|
| **AJUDA** | Lista de comandos | Ano Novo |
| **RANKING** | Posição dela e link do ranking | Ano Novo |
| **RESULTADO** | Lugar dela na última partida e quem ganhou | Ano Novo |
| **STATUS** | Se está confirmada na próxima batalha e o horário | Ano Novo |
| **FOTO** | Atualiza a foto da bolinha | Ano Novo |
| **USUARIO** | Atualiza o @ e o nome de quem mudou no Instagram | Ano Novo |
| **XP** e **PERFIL** | XP, nível e link da página do jogador | com a 2.4 e a 2.5 |
| **LOJA** e **ITENS** | Link pessoal da loja e itens que já tem | com a 2.8 |

Regras:

- só vale a palavra sozinha na mensagem (com ou sem acento, aceitando letras repetidas); o resto é conversa;
- quem tem inscrição em aberto é confirmado primeiro, seja qual for a palavra;
- quem saiu (SAIR) não recebe resposta;
- FOTO e USUARIO leem o mesmo perfil da Meta: cada um atualiza foto e @ juntos. Se a Meta não entregar o perfil
  (#9010), o pedido vai para **Atualizações pendentes** (abaixo);
- incluir "Mande AJUDA para ver os comandos" na mensagem de confirmação e fazer um post de divulgação.

**Atualizações pendentes (painel, junto com FOTO e USUARIO):**

- a pessoa recebe: "Vamos atualizar seus dados manualmente em até 1 dia útil e avisamos você por aqui";
- contador no menu do painel e aviso no Telegram quando entra um pedido novo; um pedido aberto por pessoa;
- também entra na lista quem se inscreveu sem foto por causa do #9010;
- na tela: @ atual, o que foi pedido, há quanto tempo, campo para o @ novo, envio da foto e botão "Salvar e avisar";
- ao salvar: atualiza o participante (vitórias e histórico continuam), fecha o pedido e avisa no direct;
- a API só deixa avisar até 24 h depois da última mensagem da pessoa. Mostrar o tempo que resta; se passou, salvar
  mesmo assim e oferecer "Copiar mensagem" para enviar à mão pelo Instagram;
- a reverificação semanal não pode apagar o que foi ajustado à mão quando a Meta não entrega o perfil.

## Janeiro: motivos para voltar todo dia

| Quando | Atualização | O que muda para quem joga |
|---|---|---|
| 04 a 10/01 | **2.3 Batalha da Semana** | Todo domingo, partida especial com quem subiu ao pódio na semana (top 3 de cada dia, até 21 pessoas). A primeira é em 10/01. |
| 11 a 17/01 | **2.4 XP e níveis** | Cada partida dá XP, e o nível aparece no ranking. Não muda a força de ninguém. |
| 18 a 24/01 | **2.5 Página do jogador** | `/ranking/@seu_usuario`: partidas, melhor posição, vitórias, XP e nível. |
| 31/01 | **2.6 Batalha do Mês** | Os vencedores de janeiro disputam o título do mês. Neste domingo ela entra no lugar da Batalha da Semana. |

## Fevereiro: lojinha

| Etapa | O que é |
|---|---|
| **2.7 Cosméticos** | Cor do nome, borda da foto, rastro da bolinha e música de vitória. Alguns são liberados por nível, outros são vendidos. Só visual e som: na arena principal, nada comprado muda o resultado. |
| **2.8 Lojinha** | Começa com 3 a 5 itens. Pix e cartão pelo Mercado Pago (Checkout Pro). A pessoa manda LOJA no direct e recebe um link pessoal, que já identifica o @ (sem login). Antes: plano pago da Vercel, regra de reembolso e aviso para menores. |

Músicas de vitória: usar só músicas próprias ou com licença. Música famosa pode derrubar o vídeo.

## Março: Arena Extra (teste)

Partida em outro horário, onde itens podem ajudar a sobreviver mais. Regras:

- vídeo, ranking e título separados da arena principal;
- aviso claro de que há itens com vantagem;
- sem prêmio em dinheiro ou de valor, e sem caixa-surpresa;
- vantagem pequena e com limite por pessoa;
- os mesmos itens também podem ser ganhos jogando.

## Depois

- **Conta nova com batalha de armas:** outro perfil, outro jogo, controlado pelo mesmo painel. A @follower.arena1
  continua com a arena de sempre.
- **Novos eventos:** raio, portal, terremoto e escudo.
- **Retrospectiva:** maiores campeões e maior partida do ano.
- **Imagem de prévia do link** do ranking e **estatísticas da partida**.
- **Postar o Reels sozinho** pela API oficial (precisa de nova permissão e revisão da Meta).

## Melhorias do painel (fazer quando der)

- **Inscrições travadas:** destacar quem comentou mas não recebeu ou não respondeu o direct, com um botão para
  copiar a mensagem "manda SIM no direct".
- **Crescimento:** gráfico de seguidores do perfil × participantes da arena.
- **Limpeza automática:** apagar acessos ao ranking com mais de 1 ano.

## Regras para não quebrar nada

- Mudanças no **motor do jogo** mudam o resultado das partidas novas, nunca das antigas: cada partida guarda a
  versão do motor. Subir a versão (2.1, 2.2...) a cada mudança no motor.
- Testar cada novidade com **Rodar partida de teste** antes de valer para a partida do dia.
- Temas de data (Natal, Ano Novo...) usam a opção **Tema da época** das Configurações e trocam sozinhos pela
  agenda no código. **Normal** desliga qualquer tema.
