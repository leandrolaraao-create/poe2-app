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
- Só usa o cookie de sessão do trade (POESESSID) se você entrar pelo botão "Entrar no trade" da aba Preços (opcional, aprovado pelo Leandro em 20/12/2026). A senha é digitada na página oficial, numa janela isolada sem código do app; o app nunca a vê. O cookie fica numa partição só dele e só vai para o site oficial do trade (pathofexile2.com). "Sair" apaga tudo.
