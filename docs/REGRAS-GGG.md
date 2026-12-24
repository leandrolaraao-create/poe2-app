# Regras da GGG para o app

Conferido em 10/12/2026. Confira de novo antes de cada funcionalidade nova que toque no jogo, na tela, na área de
transferência, em arquivos do jogo ou em sites da GGG. A GGG muda essas páginas sem aviso.

## Fontes oficiais

- Política para ferramentas de terceiros (seção "Third-Party Policy"): https://www.pathofexile.com/developer/docs
- Termos de Uso e Política de Privacidade: https://www.pathofexile.com/legal/terms-of-use-and-privacy-policy
- Login (OAuth) da API: https://www.pathofexile.com/developer/docs/authorization
- Resposta da GGG sobre ferramentas (Chulainn_GGG, 04/01/2024): https://www.pathofexile.com/forum/view-thread/3474232

## O que as regras dizem

| Assunto | Trecho da regra | Onde |
| --- | --- | --- |
| Ferramentas em geral | "We don't encourage players to download or run "tools" on their machine." Apps separados do jogo: "While not encouraged, these are permitted." | Third-Party Policy |
| Sem garantia | "we do not encourage the creation or use of any third-party tools"; dúvidas vão para support@grindinggear.com | Fórum, Chulainn_GGG |
| Macros (só vale se o app mandar tecla ao jogo) | "Macros must be invoked manually by the user"; "Each macro invocation must have one set function (it cannot cycle between actions)"; "The resulting function may only perform one action that interacts with the game". Nada de gatilho por timer, mudança de arquivo ou leitura de tela. | Third-Party Policy |
| Overlay (tela, área de transferência, logs) | "You may only read this information as long as the user is aware of what you are doing with that data." "Reading from the screen or clipboard may only be performed once per manual key press." | Third-Party Policy |
| Apps que mexem no jogo ou nos arquivos dele | "Executable apps that interact with the game or game files": "strictly against our Terms of Use (sections 7b, 7c, 7i)"; "will result in immediate account termination". | Third-Party Policy |
| Endereços fora da doc | "We can only support resources defined in our API Reference or listed in our Data Exports." "It is against our Terms of Use (section 7i) to reverse-engineer endpoints outside of this documentation." | Third-Party Policy |
| Dinheiro | "we cannot allow our Intellectual Property to be used to generate commercial revenue." | Third-Party Policy |
| Aviso de não afiliado | Apps públicos mostram: "This product isn't affiliated with or endorsed by Grinding Gear Games in any way." Não usar a marca como se fosse oficial. | Developer Guidelines |
| API | Cliente OAuth público em app desktop; nada de chave no código ou no instalador; User-Agent "OAuth {clientId}/{version} (contact: {contact})"; respeitar os limites de uso. Em 10/12/2026: "We are currently unable to process new applications". | Third-Party Policy e Developer Guidelines |
| Termos de Uso | 7.2: não modificar o cliente "or its data"; 7.3: sem bots; 7.5: só o cliente oficial conecta nos servidores; 7.6: sem ferramentas de extração de dados do site; 7.9: sem engenharia reversa; 22: respeitar os limites da API. A GGG coleta a lista de processos do PC (Política de Privacidade, 6). | Termos de Uso |

## Veredito por funcionalidade (versão 0.1.54)

| Funcionalidade | Veredito | Por quê |
| --- | --- | --- |
| Overlay preso à janela do jogo (electron-overlay-window) | Permitido | Só lê a posição e o foco da janela. Não lê memória, não injeta nada. |
| Escuta do teclado (uiohook) e atalhos do app | Permitido | Só escuta. O app nunca manda tecla nem clique ao jogo, então as regras de macro nem se aplicam. Tecla segurada conta uma vez. |
| Ler o item depois do Ctrl+C da pessoa | Permitido | Uma leitura por tecla apertada (o app espera até 400 ms o jogo copiar). |
| Vigiar a área de transferência em segundo plano (0.1.30 a 0.1.53) | **Violação, retirada na 0.1.54** | Lia a cada 150 ms sem tecla. Desde a 0.1.54, com a escuta do teclado parada, o Ctrl+C também para até ela voltar. |
| Aviso de não afiliado | Feito na 0.1.54 | Rodapé do app, README e NOTICE. |
| Login OAuth (desligado até a GGG reabrir os cadastros) | Permitido | Cliente público com PKCE, User-Agent no formato pedido, sem chave embutida. |
| Conferir se o jogo roda como administrador | Permitido | Só consulta a lista de processos do Windows. |
| Motor do Path of Building embutido | Permitido | MIT, usado sem modificação; a GGG tolera o PoB (tem cliente OAuth próprio). |
| Listas do trade em `data/trade2/` | Risco baixo | Endereços `/api/trade2/data/*` não estão na doc oficial (7i). Baixadas uma vez à mão; o app não chama o site. Toda a comunidade usa. |
| Câmbio oficial (Currency Exchange), fase 6a | Permitido | API pública documentada. Um pedido por hora no máximo, cache no PC, 429 respeitado. Antes de publicar o app: pôr um contato no User-Agent (a doc pede). |
| Preço em cima das casas do baú, fase 18a (0.1.98) | Permitido | Não lê a tela, a memória nem os arquivos do jogo no PC. As posições vêm de uma lista gerada na bancada; a pessoa diz qual aba está aberta. No ajuste, o app lê só a posição do mouse, uma vez por tecla. Nada é mandado ao jogo. |
| Botão "Abrir no trade" e "abrir ao copiar", fase 6b | Permitido | O app só abre a página do site no navegador; não chama a busca do trade (que não está na doc, 7i). Uma ação por tecla, nada é mandado ao jogo. |
| Preços do trade no selo e no botão "Consultar preços", fase 6c (0.1.81) | **Risco 7i, aceito pelo Leandro em 17/12/2026** ("exatamente igual ao Exiled Exchange, respeitando 1 consulta por tecla") | Chama `/api/trade2/search` e `/api/trade2/fetch`, que não estão na doc oficial (reverse-engineer endpoints, 7i). Mitigação: desligado por padrão; uma consulta (busca + 1 página de 10) por tecla ou clique, nunca em segundo plano; cabeçalhos `X-Rate-Limit-*` e `Retry-After` respeitados (o app não pede se a consulta passaria do limite); sem login nem cookie (sem POESESSID). O Exiled Exchange 2 e o Sidekick fazem o mesmo, e a GGG não os garante. |
| Trade mudou de endereço (18/12/2026), 0.1.90 | Mesmo risco 7i | O trade do PoE2 saiu de `www.pathofexile.com/api/trade2` (agora 403) para `pathofexile2.com/api/trade/search/poe2` e `/api/trade/fetch` (páginas em `pathofexile2.com/trade` e `/br/trade`). A 6c e a fase 11 usam o endereço novo. |
| Comprar pela build de referência, fase 11 (0.1.89) | **Risco 7i, o mesmo aceito pelo Leandro em 17/12/2026** (Leandro aprovou a fase 11 em 20/12) | Mesmos endereços da 6c (`/api/trade2/search` e `/api/trade2/fetch`). Só pelo botão "Buscar no trade" (uma ação da pessoa = uma busca; se o site recusar a soma ponderada por ser complexa, a mesma ação tenta uma vez a forma "pelo menos 3 destes mods"), mais até 10 páginas de 10 anúncios. Antes de cada página o limite do site manda: até 5 s de espera o app espera; mais que isso, para e mostra o que já pegou. Nunca em segundo plano. 0.1.90: sem login o site recusa a soma ponderada ("Query is too complex... Logging in will increase this limit", conferido em 20/12), então o app busca "pelo menos N destes". Login opcional (Leandro 20/12, "sim"): com "Entrar no trade", a soma ponderada vai com o cookie da pessoa (até 32 mods). Ajuste da soma mínima como o Guia do Exilado: na mesma ação, até 5 buscas a mais (poucos resultados = metade do mínimo; 10.000 ou mais = sobe o mínimo), sempre dentro do limite do site. Só únicos: opção na aba. |
| Craft assistido, fase 17 (0.1.94) | Selo permitido; preço do item pronto com o **risco 7i já aceito** (17/12) | O selo lê o item uma vez por Ctrl+Alt+C da pessoa e só mostra o próximo passo: o app nunca clica nem usa moeda. O preço do item pronto usa a mesma consulta da 6c, só pelo botão da aba (um clique = uma consulta). |
| Filtro de loot, fase 13 (0.1.92) | Permitido | O filtro de itens é uma função oficial do jogo, com regras publicadas pela GGG. O app só escreve um arquivo de texto onde a pessoa escolher na janela de salvar; não lê nem muda arquivo do jogo, e quem liga o filtro é a pessoa, nas opções do jogo. |
| Avaliação da bolsa, fase 7 (0.1.97) | Permitido; o preço segue o risco 7i da 6c | Uma tecla da pessoa em cada item, uma leitura da área de transferência por tecla. O app só mostra o destino (upgrade, base, vender, jogar fora): não lê a bolsa, não move, não vende e não descarta nada. O preço usa a mesma consulta da 6c (uma por tecla, só com a opção ligada). |
| Perfil público do site (0.1.20, retirado na 0.1.21) e POESESSID | Não usar | Endereços fora da doc (7i). |
| `Client.txt` (proposta, não aprovada) | Permitido pela GGG | A regra põe "logs" junto do overlay: pode, se a pessoa sabe o que o app faz com os dados. |
| Print da aba do baú, fase 18 (proposta) | Permitido se for um print por tecla | Regra do overlay; a pessoa precisa saber o que é lido. |
| Ler o GGPK/bundles do jogo instalado no PC da pessoa (ideia) | **Risco alto, não fazer** | "Interact with the game or game files" leva a banimento imediato. Se precisar de dado do jogo, extrair antes, fora do PC da pessoa, como o PoB. |
| Vender o app ou parte dele | Proibido | Uso comercial da propriedade da GGG. |
