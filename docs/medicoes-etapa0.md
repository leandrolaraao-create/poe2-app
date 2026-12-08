# Fase 1, etapa 0: medições do motor (nuvem)

Data: 07/12/2026. Máquina: nuvem Linux, 4 núcleos, 16 GB. PoB-PoE2 commit 97b8e1d (02/12/2026), LuaJIT compilado do repositório oficial.
Builds: `exemplo-interacoes-build/build.xml` (A) e `exemplo-interacoes-build-2/build.xml` (B). Scripts: `bench.lua`, `swap2.lua` (rodar com cwd = `src/` do PoB).

## Números medidos

| Medida | Build A | Build B |
|---|---|---|
| Subir o motor (HeadlessWrapper + dados) | 2,0 s | 2,1 s |
| Carregar a build (XML) | 0,84 s | 0,61 s |
| Cálculo completo (média de 50) | 7,4 ms | 6,1 ms |
| Preparar a calculadora de troca (`getMiscCalculator`) | 10,8 ms | 9,0 ms |
| Ler o texto de um item (`new("Item"):Item(raw)`) | 0,8 ms | 0,8 ms |
| Trocar item + recalcular (média de 75, 15 slots) | 6,9 ms | 6,2 ms |
| Pior troca | 8,1 ms | 10,8 ms |
| RAM do processo depois de carregar | ~270 MB | ~265 MB |
| RAM depois de 75 trocas | 333 MB | 351 MB |

Sanidade: trocar cada item pelo mesmo item recriado do texto deu variação 0 em todos os 15 slots das duas builds. Trocar o anel 2 para o slot do anel 1 mudou DPS, vida e resistência a raio como esperado.

## O que isso significa
- **Tecla no item**: ~1 ms para ler + ~7 ms por slot. Anel e arma de uma mão (2 slots) ficam em ~15 ms. A comunicação com o app (JSON) é bem menor que isso. Folga grande para o selo de ~2 s.
- **Abrir o app**: ~3 s para o motor ficar pronto. Ele sobe uma vez, em segundo plano.
- **RAM**: ~350 MB por motor + ~200–300 MB do Electron. Na Fase 1, um motor só: ~0,6 GB no total. Pool de 4 motores (fases 9/10/15) ≈ 1,4 GB.
- **Simulações pesadas**: ~140 trocas por segundo por núcleo. Com 4 motores, ~500/s.

## Achados para a ponte (etapa 2)
1. Nesta versão do PoB o item é criado com `new("Item"):Item(raw)`. A sintaxe antiga `new("Item", raw)` dá erro. Ponte copiada de outro projeto precisa ser conferida.
2. O `HeadlessWrapper` sobrescreve a tabela global `arg`: a ponte tem de ler os argumentos antes de carregá-lo.
3. Na build B, o grupo principal salvo tem DPS 0 (CombinedDPS = 0) e `FullDPS` = 0 nas duas (nenhuma skill marcada para "Full DPS"). Então o app **precisa mostrar e deixar escolher a skill principal** e não pode supor qual é. Sem skill com dano escolhida, o selo diz "DPS: sem dado".

## O que só dá para medir no PC do Leandro (Windows com PoE2)
- Os mesmos tempos e RAM no Windows com o `luajit.exe` (o script é o mesmo; a etapa 9 traz um botão de diagnóstico que mede isso).
- Overlay sobre o PoE2 em tela cheia ou só em "tela cheia em janela".
- Tecla global e Ctrl+C com o jogo em primeiro plano, sem roubar foco.
- Texto do Ctrl+C em pt-BR do cliente real (amostras reais).

## Licenças conferidas (repositórios clonados em 07/12/2026)
- Exiled Exchange 2 (commit cca3066, 06/09/2026): **MIT**, "Copyright (c) 2020 Alexander Drozdov". Sem outro arquivo de licença no repositório. Pode reaproveitar código com o aviso no NOTICE.
- electron-overlay-window: **MIT**, mesmo autor.
- Guia do Exilado: **MIT**, "Copyright (c) 2026 Guia do Exilado contributors" (tem NOTICE.md próprio).
