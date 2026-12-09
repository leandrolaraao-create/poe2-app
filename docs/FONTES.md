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
| Versão no instalador | commit `97b8e1d` (02/12/2026), fixado em `scripts/setup-engine.sh` (`POB_COMMIT`) |
| Versão no seu PC | O app baixa sozinho a última *release* do PoB (`src/main/engine/EngineUpdater.ts`). A versão nova só fica ativa se passar no autoteste. A versão em uso aparece no rodapé do painel do personagem ("PoB 0.24.0"). |
| Onde | `vendor/pob/` (fora do git, criado por `npm run engine:setup`) |
| Quem usa | Tudo que é número: avaliação de itens, ranking da janela de análise, ranking de gemas e pares, ganho por nó da árvore, simulação de mana, critérios |
| Atualizar | **No PC:** é automático quando o PoB lança uma release. **No instalador:** troque `POB_COMMIT` em `scripts/setup-engine.sh` pelo commit novo, rode `npm run engine:setup` e `npm test`, depois gere os nomes da árvore (item 4). |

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
| Versão | Baixados por você em 08/12/2026 |
| Onde | `data/trade2/stats-ptbr.json`, `data/trade2/stats-en.json` |
| Quem usa | Leitura do Ctrl+C em português (`src/main/item/modDictionary.ts`). Efeitos dos nós da árvore em pt (inglês do PoB → pt). Nomes das habilidades que vêm de item ("Concede Habilidade"). Nomes dos nós notáveis (item 4). |
| Atualizar | Abra os dois links no navegador, salve cada um por cima do arquivo com o mesmo nome e rode `npm test`, que mede cobertura e ambiguidades. Depois rode o script do item 4. |

## 3. Lista de itens e gemas do trade oficial (pt-BR e inglês)

| | |
|---|---|
| O que é | Os nomes de bases, únicos e gemas como aparecem no trade |
| De onde | pt: https://br.pathofexile.com/api/trade2/data/items · en: https://www.pathofexile.com/api/trade2/data/items |
| Versão | Baixados por você em 08/12/2026 |
| Onde | `data/trade2/items-ptbr.json`, `data/trade2/items-en.json` |
| Quem usa | Nome da base do item no Ctrl+C em pt → base do PoB, pareado por âncoras de únicos (`src/main/item/`). Nomes das gemas em português (item 4). |
| Atualizar | Igual ao item 2, com os links de `items`. Depois rode `python3 -I scripts/gem-names-ptbr.py` e `npm test`. |

## 4. Nomes em português gerados a partir dos itens 2 e 3

Nada aqui é digitado à mão: cada script lê os arquivos oficiais e gera um JSON.

| Arquivo gerado | Script | Fonte | Conteúdo |
|---|---|---|---|
| `src/shared/data/gem-names-ptbr.json` | `scripts/gem-names-ptbr.py` | `items-*.json` (categoria gem) | Nome da gema inglês → pt. Gema sem par aparece com "(en)", por exemplo Thunderstorm, Thrashing Vines e Vine Arrow, que ainda não estão na lista pt. |
| `src/shared/data/node-names-ptbr.json` | `scripts/node-names-ptbr.py` | `stats-*.json` (mod "Allocates #" / "Atribui #", com o id do nó) + `vendor/pob/src/TreeData/0_5/tree.json` | Nome dos nós notáveis em pt (875). Nós pequenos não estão nessa lista. |

Atualizar: depois de trocar os itens 2 e 3, ou o PoB, rode:
```
python3 -I scripts/gem-names-ptbr.py
python3 -I scripts/node-names-ptbr.py
npm test
```
Se a árvore do PoB mudar de versão (pasta nova em `TreeData/`, como `0_6`), troque o caminho `0_5` dentro de `scripts/node-names-ptbr.py`.

## 5. Amostras de Ctrl+C do jogo (testes)

| | |
|---|---|
| O que é | Texto real copiado no jogo (cliente pt-BR, Ctrl+Alt+C), usado só nos testes automáticos |
| De onde | Enviados por você em 08/12/2026 |
| Onde | `tests/fixtures/ctrlc-ptbr/` (13 itens) e `tests/fixtures/ctrlc-ptbr-print/` (1 item) · cópia em `/mnt/project-files/fase1/ctrlc-ptbr/` |
| Quem usa | `npm test`: garante que a leitura do Ctrl+C continua certa |
| Atualizar | Se um patch mudar o texto do Ctrl+C, copie alguns itens de novo no jogo, salve como .txt nessa pasta e rode `npm test` |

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
| Versão | PoB `97b8e1d`, catálogo e testes de 09/12/2026 |
| Onde | `src/shared/data/condicoes.json` (gerado por `scripts/condicoes-app.py`). O catálogo completo, a revisão e os scripts de teste ficam na pasta do projeto `catalogo-interacoes/` (fora do git). |
| Quem usa | `engine/bridge.lua`: comandos `conditions` (linha inativa na sua build, caixa ligada sem fonte, "sem dado") e `conditions_apply` (liga a caixa quando a build tem a fonte). |
| Atualizar | Na pasta `catalogo-interacoes/`: `bash atualizar.sh <repo>`, rode de novo `verificar.lua` e `verificar-gemas.lua` (teste no PoB) e reveja as linhas novas em `revisao-manual.json`. Depois `python3 -I scripts/condicoes-app.py <catalogo-interacoes/dados> <commit do PoB>` e `npm test`. |

## O que o app NÃO usa (decidido)

POESESSID, poe.ninja, poe.re (AGPL), poe2db, Client.txt, leitura da tela e leitura da memória do jogo.

## Checklist depois de um patch do jogo

1. Espere o PoB lançar a release do patch. O app no seu PC atualiza sozinho.
2. Baixe de novo os 4 arquivos do trade (itens 2 e 3) e salve por cima dos antigos em `data/trade2/`.
3. Troque `POB_COMMIT` em `scripts/setup-engine.sh` pelo commit da release e rode `npm run engine:setup`.
4. Rode os dois scripts de nomes (item 4).
4b. Regere o grafo de condições (item 9) e reveja as linhas novas.
5. Rode `npm test`.
6. Anote a data e a versão nas tabelas acima e gere uma versão nova do app.
