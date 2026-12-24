# Cronograma de melhorias (sugestão)

Ideia: **uma novidade visível por semana**, sempre no mesmo dia (ex.: domingo), com um post "Atualização 2.x"
no feed. Cada item abaixo cabe em uma semana. A ordem pode mudar: o painel **Acessos ao ranking** e os
comentários mostram o que o público mais curte.

## Dezembro: aproveitar as festas

| Quando | Atualização | O que muda para quem joga |
|---|---|---|
| até 25/12 | **2.1 Arena de Natal** ✅ no ar | Neve, gorro no campeão, presente, bola-bomba, Jingle Bells. |
| 26/12 a 02/01 | **2.2 Arena de Ano Novo** ✅ pronta | Branco e dourado no jogo, no ranking e no painel: fogos, rojão, taça, relógio, chapéu de festa e a música da virada. Entra e sai sozinha pela data. |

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
| **2.8 Lojinha** | Começa com poucos itens e pagamento conferido à mão. Automatizar só depois das primeiras vendas. |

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
