# O que o app faz e o que ele nunca faz

## Lê
- O texto que **o próprio jogo** coloca na área de transferência quando **você** aperta Ctrl+C ou Ctrl+Alt+C num item, só com o PoE2 em foco.
- O teclado, **só para escutar** o aperto de Ctrl+C (biblioteca uiohook). Uma tecla segurada conta uma vez só.
- A posição da janela do jogo, para desenhar o selo por cima (biblioteca electron-overlay-window, a mesma do Exiled Exchange 2).

## Nunca faz
- Não envia tecla nem clique ao jogo. Diferente de outras ferramentas, o app **não aperta Ctrl+C por você**: quem copia o item é você.
- Não lê a memória do jogo e não lê a tela.
- Não move, vende nem descarta itens.
- Não tira o foco do jogo: o selo é uma janela que não recebe foco nem clique.
- Não usa o cookie de sessão do site (POESESSID).
