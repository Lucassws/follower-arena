# Cronograma de melhorias (sugestão)

Ideia: **uma novidade visível por semana**, sempre no mesmo dia (ex.: domingo), com um post "Atualização 2.x"
no feed. Cada item abaixo cabe em uma semana. A ordem pode mudar: o painel **Acessos ao ranking** e os
comentários mostram o que o público mais curte.

## Dezembro: aproveitar as festas

| Semana | Atualização | O que muda para quem joga |
|---|---|---|
| 15–21/12 | **2.1 Arena de Natal** ✅ pronta | Neve caindo, fundo vermelho, parede de bengala, estrela no lugar do espinho, gorro de Papai Noel no campeão, presente que devolve vida (no lugar do coração), bola de árvore explosiva, Jingle Bells. Ranking e painel também. Liga e desliga nas Configurações. |
| 22–28/12 | **2.2 Página do jogador** | `/ranking/@seu_usuario`: todas as partidas da pessoa, melhor posição, vitórias e sequência. Botão "compartilhar" com uma imagem pronta ("Fiquei em 12º de 3.500!"). |
| 29/12–04/01 | **2.3 Ano Novo + Retrospectiva** | Fogos no pódio. Post e página "Retrospectiva 2026": maiores campeões, maior partida, quem durou mais. |

## Janeiro: motivos para voltar todo dia

| Semana | Atualização | O que muda para quem joga |
|---|---|---|
| 05–11/01 | **2.4 Temporadas** | Pontos por partida (1º = 10, 2º = 7, 3º = 5, top 10 = 1). Ranking do mês na página. No fim do mês, o campeão da temporada ganha destaque. |
| 12–18/01 | **2.5 Novos eventos** | Raio (atordoa), portal (teletransporta), terremoto (sacode tudo), escudo (um toque de proteção). |
| 19–25/01 | **2.6 Marcas dos veteranos** | Quem já venceu entra com coroa pequena; 🔥 para quem está em sequência de pódios. Dá identidade e rivalidade. |
| 26/01–01/02 | **2.7 Batalha dos Campeões** | Último dia do mês: partida especial só com quem venceu no mês. Vídeo e post próprios. |

## Fevereiro em diante: dar escala e tirar trabalho manual

| Atualização | O que é |
|---|---|
| **Arenas da semana** | Um formato por dia: "segunda tranquila" (poucos eventos), "sexta do caos" (muitos eventos), arena com duas aberturas, arena em forma de hexágono. |
| **Imagem de prévia do link** | Quando alguém manda o link do ranking no WhatsApp/Instagram, aparece uma imagem com o pódio do dia. |
| **Estatísticas da partida** | Na página: quem durou mais, maior sequência de batidas, nocautes do dia. |
| **Postar o Reels sozinho** | O worker publica o vídeo e a legenda no Instagram pela API oficial. Precisa de uma nova permissão da Meta (`instagram_business_content_publish`) e de outra revisão do app. |

## Melhorias do painel (fazer quando der)

- **Inscrições travadas:** destacar quem comentou mas não recebeu ou não respondeu o direct, com um botão para
  copiar a mensagem "manda SIM no direct".
- **Crescimento:** gráfico de seguidores do perfil × participantes da arena.
- **Limpeza automática:** apagar acessos ao ranking com mais de 1 ano.

## Regras para não quebrar nada

- Mudanças no **motor do jogo** mudam o resultado das partidas novas, nunca das antigas: cada partida guarda a
  versão do motor. Subir a versão (2.1, 2.2...) a cada mudança no motor.
- Testar cada novidade com **Rodar partida de teste** antes de valer para a partida do dia.
- Temas de data (Natal, Ano Novo...) usam a opção **Tema** das Configurações: só existe um tema no código por
  vez, e o novo substitui o anterior. **Normal** volta tudo ao visual de sempre sem mexer no código.
