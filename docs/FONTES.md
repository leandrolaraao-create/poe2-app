# Fontes de dados do app

Este registro lista todos os dados que o app usa. Para cada fonte há: o que é, de onde veio, versão ou data, onde fica, quem usa e como atualizar.
Regra nº 1: só entram dados do jogo (pelo PoB), da API ou do trade oficiais da GGG, e o texto do Ctrl+C. Qualquer fonte nova entra aqui no mesmo commit.

Depois de um patch do jogo, siga o **checklist** no fim do arquivo.

---

## 1. Motor de cálculo: Path of Building PoE2 (PoB)

| | |
|---|---|
| O que é | O motor Lua do PoB-PoE2 (MIT). Traz os dados do jogo exportados pela equipe do PoB (gemas, árvore, bases, mods, Configuração) e faz todas as contas (dano, vida, defesas, mana, ranking). |
| De onde | https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2 |
| Versão no instalador | **release v0.28.0 `e149e23`** (24/12/2026, dados do jogo 1.0.1.2.2). Nela as recompensas de missão viraram nós da árvore 1.0 (sem custo de ponto) e a Configuração perdeu as caixas de missão: o app converte a build antiga ao carregar (árvore 1.0 = pega os nós; árvore antiga = as mesmas linhas num bloco dos Custom Modifiers, título "Recompensas de missão (PoB 0.26, convertidas pelo app)"), e o otimizador não pega nem tira nó de missão. Antes: **commit `1871953`** (main do PoB de 17/12/2026, depois da release v0.26.0 de 14/12; troca feita em 18/12/2026), fixado em `scripts/setup-engine.sh` (`POB_COMMIT`). Os dados de gemas deste commit batem com o jogo 1.0.0.5.3 em 1.615 de 1.625 conjuntos de stats (conferido em 18/12; as 10 diferenças são raio de área e Heralds). Antes: **`868135a`** (main do PoB de 12/12/2026, depois do "1.0 Export"), fixado em `scripts/setup-engine.sh` (`POB_COMMIT`). É a primeira com os dados do PoE2 1.0: a release v0.25.0 (11/12) trouxe a árvore 1.0, mas ainda as gemas da 0.5 (ex.: Spell Totem 10%, a nota oficial da 1.0 diz 20%). Antes: 0.24.0 (`473b801`, dados 0.5) até 13/12/2026; `97b8e1d` até 09/12/2026. |
| Versão no seu PC | Só versão **aprovada nos números de referência** (lista em `engine/pob-aprovado.json`; desde 13/12/2026 a lista está vazia, porque nenhuma release do PoB tem os dados da 1.0 inteiros: o app usa o motor do instalador e deixa de lado a 0.24.0 baixada antes). O app baixa a release nova do PoB só se ela estiver na lista e passar no autoteste. Versão baixada antes e não aprovada fica de lado (o app usa a do instalador e avisa no registro). A versão em uso aparece no rodapé do painel do personagem. |
| Onde | `vendor/pob/` (fora do git, criado por `npm run engine:setup`) |
| Quem usa | Tudo que é número: avaliação de itens, ranking da janela de análise, ranking de gemas e pares, ganho por nó da árvore, simulação de mana, critérios |
| Atualizar | Toda segunda a CI roda a **checagem do PoB novo** (`.github/workflows/pob-novo.yml`): os números de referência (item 10) com a release mais nova. Passou: a versão entra em `engine/pob-aprovado.json` e `POB_COMMIT`, com `npm run engine:setup`, `npm test` e os nomes da árvore (item 4), numa versão nova do app. Falhou: o resumo da execução lista cada número que mudou, para decidir antes de aprovar. |

Componentes do motor, todos fixados por commit:

| Componente | Commit | Arquivo |
|---|---|---|
| LuaJIT (Linux, testes e desenvolvimento) | `b82d612` | `scripts/setup-engine.sh` (`LUAJIT_COMMIT`) |
| luautf8 | `a845c5b` | `scripts/setup-engine.sh` (`LUAUTF8_COMMIT`) |
| LuaJIT (luajit.exe do Windows, mesma versão da lua51.dll do PoB) | `2460b3f` | `scripts/build-luajit-exe.sh` (`LUAJIT_WIN_COMMIT`) |

## 2. Textos de mods do trade oficial (pt-BR e inglês)

| | |
|---|---|
| O que é | A lista oficial de mods do trade. O mesmo id liga o texto em português ao texto em inglês. |
| De onde | pt: https://br.pathofexile.com/api/trade2/data/stats · en: https://www.pathofexile.com/api/trade2/data/stats |
| Versão | Baixados em 18/12/2026 pelo navegador do app de desktop do seu PC (a nuvem recebe "Forbidden"); antes, 17/12 (1.0) e 08/12 (0.5). Em 18/12: 9.461 mods (+14) e 4.381 itens (+1) |
| Onde | `data/trade2/stats-ptbr.json`, `data/trade2/stats-en.json` |
| Quem usa | Leitura do Ctrl+C em português (`src/main/item/modDictionary.ts`). Com os termos do jogo em português (opção; o padrão desde 0.1.76 é inglês): efeitos dos nós da árvore em pt (inglês do PoB → pt). Nomes das habilidades que vêm de item ("Concede Habilidade"). Nomes dos nós notáveis (item 4). |
| Atualizar | Abra os dois links no navegador, salve cada um por cima do arquivo com o mesmo nome e rode `npm test`, que mede cobertura e ambiguidades. Depois rode o script do item 4. |

## 3. Lista de itens e gemas do trade oficial (pt-BR e inglês)

| | |
|---|---|
| O que é | Os nomes de bases, únicos e gemas como aparecem no trade |
| De onde | pt: https://br.pathofexile.com/api/trade2/data/items · en: https://www.pathofexile.com/api/trade2/data/items |
| Versão | Baixados em 18/12/2026 pelo navegador do app de desktop do seu PC (a nuvem recebe "Forbidden"); antes, 17/12 (1.0) e 08/12 (0.5). Em 18/12: 9.461 mods (+14) e 4.381 itens (+1) |
| Onde | `data/trade2/items-ptbr.json`, `data/trade2/items-en.json` |
| Quem usa | Nome da base do item no Ctrl+C em pt → base do PoB, pareado por âncoras de únicos (`src/main/item/`). Ctrl+C em inglês: a lista en confirma a base e acha a base dentro do nome de item mágico. Nomes das gemas em português (item 4, só com os termos do jogo em português). |
| Atualizar | Igual ao item 2, com os links de `items`. Depois rode `python3 -I scripts/gem-names-ptbr.py` e `npm test`. |

## 4. Nomes em português gerados a partir dos itens 2 e 3

Só valem com a opção "Termos do jogo: português" nas Configurações. Desde a 0.1.76 o padrão é inglês (Leandro joga com o cliente em inglês): o nome do PoB vai para a tela como está, para gemas, nós (todos, não só os notáveis), mods, classes e ascensões.

Nada aqui é digitado à mão: cada script lê os arquivos oficiais e gera um JSON.

| Arquivo gerado | Script | Fonte | Conteúdo |
|---|---|---|---|
| `src/shared/data/gem-names-ptbr.json` | `scripts/gem-names-ptbr.py` | `items-*.json` (categoria gem) | Nome da gema inglês → pt. Gema sem par aparece com "(en)", por exemplo Thunderstorm, Thrashing Vines e Vine Arrow, que ainda não estão na lista pt. |
| `src/shared/data/node-names-ptbr.json` | `scripts/node-names-ptbr.py` | `stats-*.json` (mod "Allocates #" / "Atribui #", com o id do nó) + `vendor/pob/src/TreeData/1_0/tree.lua` (lido pelo luajit do motor com `scripts/tree-names.lua`) | Nome dos nós notáveis em pt. Em 17/12/2026, com as listas 1.0: 880, nenhum descartado (eram 805 com as listas da 0.5). Nós pequenos não estão nessa lista. |

Atualizar: depois de trocar os itens 2 e 3, ou o PoB, rode:
```
python3 -I scripts/gem-names-ptbr.py
python3 -I scripts/node-names-ptbr.py
npm test
```
Se a árvore do PoB mudar de versão (pasta nova em `TreeData/`, como `1_1`), troque o caminho `1_0` (variável `TREE`) dentro de `scripts/node-names-ptbr.py`.

## 5. Amostras de Ctrl+C do jogo (testes)

| | |
|---|---|
| O que é | Texto real copiado no jogo (cliente pt-BR, Ctrl+Alt+C), usado só nos testes automáticos |
| De onde | Enviados por você em 08/12/2026 |
| Onde | `tests/fixtures/ctrlc-ptbr/` (13 itens) e `tests/fixtures/ctrlc-ptbr-print/` (1 item) · cópia em `/mnt/project-files/fase1/ctrlc-ptbr/` · cliente em inglês (0.1.76): `tests/fixtures/ctrlc-en-pob/` (2 itens copiados do jogo que o próprio PoB usa nos testes dele, `spec/System/TestItemParse_spec.lua`, Ctrl+C simples e de antes da 1.0). Cópias reais do Leandro no cliente em inglês, modo avançado (Ctrl+Alt+C, jogo 1.0, 17/12/2026): `tests/fixtures/ctrlc-en/` (6 itens: varinha única, elmo, peitoral e luvas raros, anel e amuleto mágicos); o PoB entende todas as linhas e armadura/ES batem. Ainda sem amostra de arma com dano físico/crítico/ataques por segundo, nem de item corrompido, no cliente em inglês. |
| Quem usa | `npm test`: garante que a leitura do Ctrl+C continua certa |
| Atualizar | **Pendente para a 1.0 (13/12/2026):** as amostras são da 0.5; a besta (14) e a maça única (01) mudaram de base na 1.0 e 3 testes falham até virem amostras novas. Se um patch mudar o texto do Ctrl+C, copie alguns itens de novo no jogo, salve como .txt nessa pasta e rode `npm test` |

## 6. Builds de teste

| | |
|---|---|
| O que é | Personagens salvos pelo PoB, usados só nos testes |
| Onde | `tests/fixtures/build-a.xml`, `build-b.xml`, `build-vazia-ranger.xml`, `build-condicoes.xml` (Warrior com maça montada à mão no formato do PoB, para o grafo de condições) |
| Atualizar | Não precisa. Se o PoB deixar de abrir algum, os testes avisam. |

## 7. O seu personagem

| | |
|---|---|
| O que é | Árvore, itens, gemas e Configuração do seu personagem |
| De onde | O arquivo .xml que o PoB salva, ou o código do PoB colado no app. O app não lê o jogo. |
| Onde | O caminho do arquivo fica nas Configurações do app (`pobBuildFile`). |
| Atualizar | No PoB, importe de novo, salve com Ctrl+S e aperte a tecla de atualizar no jogo (padrão F9) |

## 8. API oficial da GGG (desligada)

| | |
|---|---|
| O que é | O login oficial (OAuth) para puxar o personagem direto da conta |
| Estado | O código está pronto e desligado, porque a GGG não aceita pedidos novos de client_id desde 08/12/2026 |
| Onde | `src/main/` (etapa 3) |

---

## 9. Grafo de condições (quem aplica e quem consome cada estado)

| | |
|---|---|
| O que é | Para cada estado do jogo (congelado, inflamado, cargas, cegueira, infusões...): que linhas de gemas, árvore e itens o aplicam e quais dependem dele. Diz se o PoB calcula a linha (e qual caixa da Configuração liga), ou se ignora. |
| De onde | Tudo do PoB (item 1): stats das gemas, árvore, mods de item, caixas da Configuração e o ModParser. O que é aplicar ou consumir é lido por regra de frase e conferido à mão (revisão de 09/12/2026). Nomes pt dos estados vêm do trade oficial (item 2). |
| Confirmação | Só entram linhas confirmadas: **pob** = ligar e desligar a condição muda o número no PoB (teste automático em builds de teste); **sem dado** = o PoB marca o stat como não suportado e a linha foi lida à mão. Linhas sem confirmação ficam fora. |
| Versão | PoB `868135a` (dados da 1.0), catálogo regerado e testado no PoB em 13/12/2026: 253 casos de árvore/itens (226 confirmados) e 45 de gemas. Antes: `97b8e1d`, 09/12/2026 |
| Onde | `src/shared/data/condicoes.json` (gerado por `scripts/condicoes-app.py`). O catálogo completo, a revisão e os scripts de teste ficam na pasta do projeto `catalogo-interacoes/` (fora do git). |
| Quem usa | `engine/bridge.lua`: comandos `conditions` (linha inativa na sua build, caixa ligada sem fonte, "sem dado") e `conditions_apply` (liga a caixa quando a build tem a fonte). |
| Atualizar | Na pasta `catalogo-interacoes/`: `bash atualizar.sh <repo>`, rode de novo `verificar.lua` e `verificar-gemas.lua` (teste no PoB) e reveja as linhas novas em `revisao-manual.json`. Depois `python3 -I scripts/condicoes-app.py <catalogo-interacoes/dados> <commit do PoB>` e `npm test`. |

## 10. Números de referência (etapa de base)

| | |
|---|---|
| O que é | Os números que o próprio PoB calcula, sozinho e sem a ponte do app, para 5 builds fixas, mais o selo de 3 amostras de Ctrl+C. O teste confere duas coisas: que o app dá os mesmos números que o PoB e que nada mudou sem querer. |
| De onde | PoB (item 1), pelo mesmo caminho da tela do PoB (`tests/golden/pob-oficial.lua`). Builds: as do item 6, mais a de nível 2 e a corpo a corpo do catálogo. |
| Versão | 18/12/2026, PoB `1871953`: só `corpo-a-corpo` e `teste-condicoes` mudaram e foram regravados (Boneshatter passou a ter o tempo extra de ataque que vem dos dados 1.0, PoB #2812: 1,35 → 0,84 ataque/s); os outros ficaram iguais. Antes: regravados com o PoB `868135a` (dados da 1.0) em 13/12/2026; antes, 0.24.0 em 09/12/2026 (a versão fica anotada em cada arquivo). Mudaram só por causa dos dados da 1.0; a ponte do app continua dando o mesmo número que o PoB sozinho |
| Onde | `tests/golden/builds/*.xml` (builds), `tests/golden/*.json` (números), `tests/golden/itens.json` (selos), `tests/golden.test.ts` (teste) |
| Quem usa | A CI em toda PR e em todo push na main (Linux e Windows), e a checagem semanal do PoB novo |
| Atualizar | Só de propósito, depois de entender por que o número mudou (patch aprovado): `GOLDEN_UPDATE=1 npx vitest run tests/golden.test.ts` e commit dos arquivos. |

## 11. Solver HiGHS (árvore pelo solver)

| | |
|---|---|
| O que é | O HiGHS (licença MIT), solver de programação inteira, no pacote npm `highs` (WebAssembly, sem programa à parte). Só escolhe o conjunto de nós; todos os números vêm do PoB (item 1). |
| Versão | `highs` 1.16.0 (`package.json`), escolhido em 10/12/2026 depois de comparar com o OR-Tools CP-SAT em 2 builds de teste (mesmas árvores; HiGHS de 0,1 a 0,8 s, CP-SAT até 60 s sem provar a melhor no modo de refazer a árvore). |
| Onde | `node_modules/highs` (no instalador fica fora do app.asar, `asarUnpack`), roda numa thread separada (`src/main/build/HighsWorker.ts`) |
| Atualizar | `npm install highs@<versão> --save` e `npx vitest run tests/fase16.test.ts` (modelo e árvore final = PoB sozinho). |

## 12. Glossário oficial e notas de patch (bancada, desde 13/12/2026)

| | |
|---|---|
| O que é | (a) Glossário do jogo (tabela `KeywordPopups`: as definições ao passar o mouse em palavras-chave como Infusão, Totem, Vestígio) e buffs (`BuffDefinitions`), em inglês e português; (b) notas de patch oficiais |
| De onde | (a) servidor de patch da GGG, `patch-poe2.poecdn.com/<versão>/Bundles2/`, extraído com `pathofexile-dat` 16.1.1 (npm, MIT). Versão: **1.0.0.5.3** (18/12/2026; antes 1.0.0.3.3 de 13/12). Desde 18/12 também `Stats`, `PassiveSkills`, `ActiveSkills`, `GrantedEffects`, `GrantedEffectsPerLevel`, `GrantedEffectStatSets`, `GrantedEffectStatSetsPerLevel` e `Mods` (números das gemas, passivas e mods direto do jogo, para conferir o PoB); (b) notas oficiais em `pathofexile2.com/community/patch-notes`: 1.0.0 (post 683) e os 19 hotfixes até 1.0.0c Hotfix 5 (post 15409), lidos em 18/12/2026 pelo navegador do seu PC (a nuvem recebe o desafio Cloudflare) |
| Onde | Fora do git, na pasta do projeto: `dados-jogo-1.0.0.5.3/` (a `dados-jogo-1.0.0.3.3/` fica como histórico), `planejamento-evolucao/notas-oficiais-1.0.0.txt` e `notas-oficiais/` (hotfixes) |
| Quem usa | Ninguém no app. Serve para confirmar uma interação antes de ela virar regra (ordem de consulta em `planejamento-evolucao/fontes-de-interacoes.md`). O app não lê arquivos do jogo em tempo de execução (regras da GGG) |
| Atualizar | Achar a versão nova (o índice `Bundles2/_.index.bin` responde 200 no servidor de patch), trocar "patch" no `config.json` da pasta e rodar `npx pathofexile-dat`; ler as notas novas no site oficial |

## 13. Preços: câmbio oficial da GGG (fase 6a, desde 17/12/2026)

| | |
|---|---|
| O que é | Resumo por hora do Currency Exchange do jogo: para cada par de itens, a quantidade negociada de cada lado e a menor e a maior taxa da hora |
| De onde | `GET https://web.poecdn.com/api/currency-exchange/poe2/<hora>`, API pública documentada em pathofexile.com/developer/docs/reference (sem login). A doc diz que é só histórico: a hora em curso não sai |
| Conta | Preço = quantidade negociada da moeda ÷ quantidade negociada do item, no par direto com Orbe Divino, Exaltado ou do Caos (sem converter por outra moeda). A faixa mostra a menor e a maior taxa vistas na hora |
| Nomes | O câmbio devolve o código interno do item (`Metadata/Items/...`). O nome en e pt vem da tabela `BaseItemTypes` dos arquivos oficiais (servidor de patch, patch 1.0.0.3.3), extraída na bancada com `pathofexile-dat` e gerada por `scripts/cambio-nomes.py` em `data/cambio/nomes.json`. O app não lê arquivos do jogo no PC |
| Quando | Um pedido por hora no máximo, guardado em cache no PC; 429 respeitado. Desliga na aba Preços |
| Atualizar | Depois de um patch: exportar `BaseItemTypes` (como no item 12) e rodar `python3 -I scripts/cambio-nomes.py <pasta tables> <patch>` |

## 13a. Casas das abas especiais do baú (fase 18a, desde 24/12/2026)

| | |
|---|---|
| O que é | Posição, tamanho e item de cada casa das 9 abas especiais com item fixo por casa, e o nome das abas (en e pt) |
| De onde | Tabelas `CurrencyStashTabLayout`, `EssenceStashTabLayout`, `SocketableStashTabLayout`, `RitualStashTabLayout`, `DeliriumStashTabLayout`, `BreachStashTabLayout`, `AbyssStashTabLayout`, `ExpeditionStashTabLayout`, `FragmentStashTabLayout`, `StashTabAffinities` e `BaseItemTypes` dos arquivos oficiais (servidor de patch da GGG, **1.0.1.2.2**), extraídas na bancada com `pathofexile-dat`. Substitui o layout da comunidade (Exile-UI) previsto no plano |
| Onde | `data/bau/layout.json`, gerado por `scripts/bau-layout.py`. Tabelas e `config.json` em `fase18-bau/` na pasta do projeto |
| O que o jogo não diz | Em que ponto da tela o baú começa. A pessoa mede uma vez, apontando o mouse para duas casas; fica em `bau.json` na pasta de dados do app e vale só para aquele tamanho de janela |
| Limites | O schema da comunidade tem colunas deslocadas ou sem nome em Fragment, Expedition e Breach; o script usa a coluna que vale 78 (tamanho da casa) em toda linha e para se deixar de valer. Casas de uso livre e de itens com mods ficam sem preço |
| Atualizar | Depois de um patch: exportar as tabelas (no `pathofexile-dat`, dar nome `u<posição>` às colunas sem nome) e rodar `python3 -I scripts/bau-layout.py <pasta tables> <patch>` |

## 14. Busca no trade oficial (fase 6b, desde 17/12/2026)

O app monta o endereço da página de busca do site oficial (`/trade2/search/poe2/<liga>?q=<busca>`) com a base, o nome (único) e os mods do item pelos ids das listas do item 2, com mínimo = valor × a % escolhida (padrão 80%). Quem abre e consulta é o navegador da pessoa: o app não faz pedido nenhum ao trade.

## 15. Preços do trade no selo (fase 6c, desde 17/12/2026, risco 7i aceito pelo Leandro)

| | |
|---|---|
| O que é | Total de itens à venda e os 10 mais baratos (preço pedido pelo vendedor, sem conversão, e há quanto tempo foi publicado) para a mesma busca da 6b |
| De onde | `POST <site>/api/trade2/search/poe2/<liga>` e `GET <site>/api/trade2/fetch/<ids>?query=<id>&realm=poe2` (site www ou br, pelo idioma do cliente). **Fora da API documentada** (ver docs/REGRAS-GGG.md). Mesmo caminho do Exiled Exchange 2 (MIT) |
| Quando | Só com a opção ligada na aba Preços: uma consulta por Ctrl+C no jogo, ou pelo botão do item. Limites do site lidos dos cabeçalhos a cada resposta |

## 16. Como saber que saiu versão nova (desde 18/12/2026)

| | |
|---|---|
| O que é | Um script só de leitura que diz o que mudou nas fontes oficiais desde a última conferência |
| Onde | Fora do git, na pasta do projeto: `fontes-atualizacao/verificar-atualizacoes.sh` e `fontes-atualizacao/estado.env` (última versão conferida de cada fonte) |
| O que confere | (1) dados do jogo: testa `Bundles2/_.index.bin` das versões seguintes no servidor de patch (200 = existe); (2) PoB-PoE2: commit do ramo principal e release mais nova, com a lista de commits novos; (3) notas oficiais: a nuvem não lê (Cloudflare), o script lembra de abrir `pathofexile2.com/community/patch-notes` no navegador do PC e comparar com o último post conferido |
| Quando | Toda vez que o jogo tiver patch ou hotfix, e antes de cada versão do app. Depois de conferir, atualizar `estado.env` e as tabelas acima |
| Pesquisa de cobertura | Quem lê o quê: `cobertura-motor/fontes-1.0/fontes-pecas.md` (peça → fonte → o que falta), refeita a cada PoB novo com os scripts da mesma pasta |

## 17. Craft assistido (fase 17, desde 24/12/2026)

| | |
|---|---|
| O que é | Mods que podem nascer em cada base e o nível de cada um; nível mínimo das moedas Greater e Perfect; o que cada essência e liga garante; o que cada moeda e presságio faz |
| De onde | Arquivos oficiais do jogo, patch **1.0.1.2.2** (servidor de patch, `pathofexile-dat`): `Mods`, `ModFamily`, `Tags`, `Stats`, `BaseItemTypes`, `ItemClasses`, `CurrencyItems`, `TieredCurrency`, `Essences`, `EssenceMods`, `EssenceTargetItemCategories`, `KeywordPopups` (glossário: 1+1 no mágico, 3+3 no raro, 1 mod Crafted, Fractured não sai, Minimum Modifier Level). O texto dos mods e as tags das bases vêm do PoB (item 1) |
| Onde | `data/craft/craft.json`, gerado por `scripts/craft-pob.lua` + `scripts/craft-dados.mjs` |
| **O que NÃO existe** | O **peso** (frequência) de cada mod: em `SpawnWeight_Values` só há 0 e 1. Os pesos que circulam (Craft of Exile, poe2db) são estimativas da comunidade por recombinador e anúncios, sem amostra nem patch declarados; os próprios sites dizem que não vêm do jogo. Por isso a chance é "sem dado". O script para com erro se um patch trouxer pesos de verdade |
| Conferência | Níveis e bases dos mods iguais aos do PoB `1871953`. A faixa de 22 mods mudou no jogo depois do PoB (`SpellDamage1-6`, `Fire/Cold/Lightning/ChaosDamagePercent1-4`): vale a do jogo |
| Fora | Mods que só nascem pela tag do Genesis Tree; essências e ligas cujo mod não tem texto no PoB (Delirium, Sanguar, Bloodbound e uma parte da Adaptive Alloy); presságios sem negócio no câmbio da liga (Homogenising, Coronation) |
| Atualizar | Exportar as tabelas do patch novo (en e pt) e rodar `luajit scripts/craft-pob.lua . > /tmp/pob.json && node scripts/craft-dados.mjs <pasta tables> /tmp/pob.json <patch>`; ler os avisos; `npx vitest run tests/fase17.test.ts` |

## 18. Filtro de loot (fase 13, desde 24/12/2026)

| | |
|---|---|
| O que é | Regras do arquivo .filter, classes, bases e nomes dos mods que o app escreve no filtro |
| De onde | Regras: página oficial https://www.pathofexile.com/item-filter/about (inclui as marcadas "PoE2-only"). Classes e bases novas da 1.0: post oficial https://pathofexile2.com/community/post/1420. Nomes, classe, nível de queda e nome dos mods: tabelas `BaseItemTypes`, `ItemClasses` e `Mods` dos arquivos oficiais (servidor de patch, **1.0.1.2**, com `pathofexile-dat` 16.1.1). Onde cada mod nasce: PoB (item 1) |
| Conferência | 24/12/2026: as 1.895 bases do PoB existem no jogo (3 com outro nome, o app usa o oficial) e os 2.637 mods têm o mesmo nome e nível |
| Onde | `src/shared/data/filtro-loot.json`, gerado por `scripts/filtro-dados.py` (usa `scripts/filtro-dados.lua`) |
| O que o filtro lê | Classe, base, raridade, nível do item, defesas da base, nível de queda, nome do mod |
| Sem dado | Valor do mod e nome do único (o filtro não tem condição para isso); se o filtro lê mod de item não identificado; se o texto em inglês vale no cliente em português; se Machado, Garra e Mangual são aceitos como classe na 1.0 (não estão no post, então não entram no "esconder") |
| Atualizar | Exportar as três tabelas do patch novo (as colunas estão em `dados-jogo-1.0.1.2/config.json`, na pasta do projeto) e rodar `python3 -I scripts/filtro-dados.py <pasta tables> <versão>`; depois `npx vitest run tests/fase13.test.ts` |

## O que o app NÃO usa (decidido)

POESESSID, poe.ninja, poe.re (AGPL), poe2db, Client.txt, leitura da tela e leitura da memória do jogo.

## 19. Mudanças de cada patch (alerta de patch)

| | |
|---|---|
| O que é | O que mudou de uma versão do jogo para a outra: habilidades por nível, suportes, nós, linhas de item, bases, únicos, glossário e grafo de condições. Cada mudança diz a fonte: `jogo` (a tabela oficial mudou), `texto` (só a redação) ou `pob` (correção de dado do PoB, não é o patch). |
| De onde | Tabelas oficiais do jogo no servidor de patch da GGG (`patch-poe2.poecdn.com`, lidas na bancada com `pathofexile-dat` 16.1.1; o app não lê arquivo do jogo), textos do PoB de cada versão e o grafo (item 9) refeito nas duas versões. |
| Versão | 1.0.0.5.3 (PoB `18719539`, 0.26.0) para 1.0.1.2.2 (PoB `faa9f432`, 0.28.0), feito em 24/12/2026 |
| Onde | `src/shared/data/patches/` (um JSON por patch e o `index.ts`). As duas versões extraídas ficam em `/mnt/project-files/patches/`, porque o servidor apaga as antigas. |
| Quem usa | Aba Patch do jogo e o aviso na lateral (`src/shared/patch.ts`, `src/main/patch/PatchApp.ts`) |
| Atualizar | 1) `bash scripts/patch/gerar.sh <pasta> <versão do jogo> <commit do PoB com o export dela>`. 2) A versão velha: descompacte a de `/mnt/project-files/patches/`. 3) `python3 -I scripts/patch/comparar.py <velha> <nova> src/shared/data/patches/<de>-<para>.json <relatorio.md>`. 4) Leia o relatório inteiro; linha do grafo lida errado entra em `revisao-manual.json`. 5) Acrescente o arquivo no fim da lista do `index.ts`, guarde a versão nova em `/mnt/project-files/patches/` e rode `npm test`. |

## 20. Nível das recompensas de missão

| | |
|---|---|
| O que é | Nível da área onde o jogo dá cada recompensa de missão permanente. A build montada no app só ganha as que o nível dela alcança |
| De onde | Tabelas oficiais do jogo (`patch-poe2.poecdn.com`, `pathofexile-dat` 16.1.1): marca da missão no `stringId` do nó → `MapPins` → `WorldAreas.AreaLevel`. Sem pino com a marca: área citada nos passos da missão (`QuestStates`) |
| Versão | 1.0.1.2.2, conferido em 25/12/2026 |
| Valores | Clearfell 2, Freythorn 11, Ogham Manor 15, Spires of Deshar 30, Jiquani's Machinarium 37, Azak Bog 40, Eye of Hinekora 46, The Cisterns 55, Blighted Crypt 58, ilhas de Vorana, Uhtred e Medved 65 |
| Limite | As três da 1.0.1 (Vorana's, Uhtred's e Medved's Boon): o jogo liga a recompensa ao chefe pelo nome e o chefe à área (`Bosses`), e nenhuma tabela diz "este chefe dá este item". Alcançar o nível não prova que a pessoa fez a missão, e a tela avisa |
| Onde | `C2.MISSOES_026` e `C2.MISSOES_101` em `engine/bridge.lua` |
| Atualizar | `bash scripts/missoes/gerar.sh <pasta> <versão do jogo>` e compare com as duas tabelas |

## Checklist depois de um patch do jogo

0. Rode `fontes-atualizacao/verificar-atualizacoes.sh` (item 16) e abra as notas oficiais no navegador.
1. Espere o PoB lançar a release do patch e a checagem semanal (ou rode na mão em Actions › Checagem do PoB novo). O app no seu PC só passa para ela depois de aprovada (item 10).
2. Baixe de novo os 4 arquivos do trade (itens 2 e 3) e salve por cima dos antigos em `data/trade2/`.
3. Troque `POB_COMMIT` em `scripts/setup-engine.sh` pelo commit da release e rode `npm run engine:setup`.
4. Rode os dois scripts de nomes (item 4).
4b. Regere o grafo de condições (item 9) e reveja as linhas novas.
5. Rode `npm test`. Se os números de referência mudarem, entenda o porquê e regrave (item 10). Adicione a versão em `engine/pob-aprovado.json`.
6. Anote a data e a versão nas tabelas acima e gere uma versão nova do app.
7. Extraia de novo o glossário (item 12) e leia as notas de patch oficiais: cada linha que muda uma interação vira regra com citação.
8. Refaça a comparação do patch (item 17), para a aba Patch do jogo avisar o que mudou na build.
