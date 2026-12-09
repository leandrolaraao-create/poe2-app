# Versões do instalador

Cada instalador entregue ao Leandro ganha o próximo número, em sequência: 0.1.N, onde N conta os instaladores
gerados pela CI desde o primeiro (08/12/2026). A versão fica em `package.json`; **suba o N em todo push que gera
instalador** (todo push para o GitHub gera um).

| Versão | Commit | O que trouxe |
| --- | --- | --- |
| 0.1.1 a 0.1.12 | 8b4d21f … 19d60f8 | instaladores gerados antes da numeração; todos se chamavam 0.1.0 |
| 0.1.13 | 94ab719 | versão na tela e numeração em sequência |
| 0.1.14 | af9898a | teclas gravadas apertando (sem lista); janela de análise arrastável e redimensionável pelas bordas |
| 0.1.15 | 116c449 | Diagnóstico mostra a última tecla de copiar e o que o app fez com ela; botão Salvar das configurações corrigido |
| 0.1.16 | 00194bc | Diagnóstico conta as teclas recebidas pela escuta (e quantas com o jogo em foco) e mostra o erro se o overlay não ligar |
| 0.1.17 | 61800de | fechar a janela encerra o app de vez; só uma cópia do app por vez; registro (logs) em arquivo com botão no Diagnóstico |
| 0.1.18 | 16d0811 | janela de análise: modo interativo com rolagem, filtro de slots e troca de skill (ranking recalculado); DPS "de X para Y"; "sem mudança" agrupados |
| 0.1.19 | f3e44c8 | botão "Limpar janela" na janela de análise (modo interativo, dois cliques) e no app |
| 0.1.20 | 1250139 | importar/atualizar o personagem pelo perfil público do site da GGG (conta#número + lista de personagens), além do código do PoB; o usuário escolhe |
| 0.1.21 | ca4a8ea | tira a importação pelo perfil público: o site da GGG não tem perfil de PoE2 e devolvia os personagens do PoE1 |
| 0.1.22 | 81a0378 | importar pelo arquivo da build salvo no PoB; tecla (padrão F9) e botão "Atualizar personagem" que releem o arquivo e recalculam a janela de análise |
| 0.1.23 | 1ffe66e | não precisa mais reiniciar o PC: cópia travada é encerrada ao abrir de novo, motor órfão é encerrado, instalador fecha o app antes de instalar |
| 0.1.24 | 5a5811c | escuta do teclado tirada pelo Windows é religada sozinha (20 s sem tecla/clique com o jogo em foco, ou ao voltar ao jogo); fechar não trava mais no erro do hook |
| 0.1.25 | e6e9a24 | registro da saúde da escuta (eventos por minuto com o jogo em foco) e se o app roda como administrador |
| 0.1.26 | 99fe4b3 | subgrupos "Pode usar agora" / "Ainda não pode usar"; requisito do próprio item não é mais "quebra"; botões da janela clicáveis sem modo; tradução de "reduzidos/menos"; nomes com acento não saem mais corrompidos nos avisos |
| 0.1.27 | d6f81dc | layout novo na identidade da Gema (cores, fontes, ícones por slot e estatística); 3 grupos por slot (Upgrade agora / Upgrade futuro / Pior ou quebra a build); cada item mostra tudo que ganha e perde em duas colunas por categoria (ataque, defesa, resistências, atributos); números a mais do PoB (EHP, maior golpe, spirit livre, mana, armadura, evasão, velocidade, crítico, bloqueio, custo de mana, For/Des/Int); itens Normais (brancos) avaliados; DPS por skill logo abaixo do nome do item (principal ★ + skills marcadas para acompanhar, salvas) |
| 0.1.28 | 6be4fe4 | botões da janela de análise clicáveis de primeira sem o modo (a atualização da janela não desliga mais o clique com o mouse em cima); fileira "Acompanhar" não muda de lugar ao trocar a principal; escuta só é religada após 30 s sem nenhum evento (nem mouse), nunca com o mouse sobre os botões, com espera entre desligar e ligar e intervalo crescente |
| 0.1.29 | b325221 | nada do item some: "Outros efeitos (fora das contas)" lista cada mod que não muda nenhum número mostrado (o PoB calcula o item sem o mod), linhas sem tradução e efeitos que o PoB não calcula; "Concede Habilidade" lida do Ctrl+C e enviada ao PoB; categoria das faixas como etiqueta própria; coluna vazia (só ganha ou só perde) some; "mana máxima" no lugar de "mana" |
| 0.1.30 | 878a516 | Ctrl+C também pela área de transferência (funciona mesmo com a escuta do teclado parada); botões da janela de análise ligados pela posição do cursor (sem depender da escuta); escuta do teclado num processo separado, recriado do zero quando para (cursor se mexe e a escuta não recebe nada); aviso quando o jogo roda como administrador |
| 0.1.31 | c307d04 | "Skills e suportes que dão mais dano" na tela do app: DPS de cada skill, quanto cada suporte vale (DPS sem ele) e as melhores trocas de suporte entre as skills da build, com efeito na outra skill e aviso de quebra (só gemas da build) |
| 0.1.32 | a82a0e1 | "Melhores gemas no seu nível": o PoB testa todas as skills e suportes que o personagem pode usar (nível e atributos) e rankeia skill + suportes por DPS; modos Rápido e Completo, com barra de progresso, tempo estimado e cancelar, num motor separado (Ctrl+C não espera); "Upgrade futuro" com o que falta |
| 0.1.33 | 96ae234 | ranking de gemas respeita o tier do jogo: skill só entra se o tier (I, III, V… da lapidação) cabe no maior nível de gema que o nível do personagem libera; suporte só se o tier cabe no nível da gema de suporte bruta (padrão pelo nível do personagem, escolhível 1-5); "Upgrade futuro" diz o nível ou a gema bruta que falta |
| 0.1.34 | 0c87305 | atalhos do app (janela de análise, limpar, ajuste, atualizar) passam a ir pelo Windows (RegisterHotKey) quando a escuta do teclado para com o jogo em foco, e voltam à escuta quando ela revive; confere se o jogo roda como administrador assim que ele é encontrado (registrado no log); vigia da escuta espaça as tentativas de verdade (antes recomeçava a cada 10 s) |
| 0.1.35 | bd61076 | ✕ em cada item da janela de análise para fechar só ele; nas Configurações: números de rank ficam até a tecla de apagar ou somem sozinhos depois de N segundos, e a tecla de apagar pode limpar a lista junto (opcional) |
| 0.1.36 | 306148c | ordem do ranking escolhida pelo usuário nas Configurações (DPS, EHP, velocidade de movimento, vida, ES, resistências, regeneração, maior golpe, armadura, evasão, bloqueio, atordoamento, mana, spirit; padrão DPS › EHP, antes DPS › vida › ES); velocidade de movimento, regeneração de vida e limite de atordoamento do PoB nas colunas Ganha/Perde; a ordem aparece no topo da janela de análise |
| 0.1.37 | 72a9de1 | nomes de skills e gemas em português como no cliente pt-BR (lista oficial do trade; sem par = "(en)"), efeitos dos nós da árvore em português, menu da janela em português (Arquivo, Editar, Exibir, Janela); teste do atualizador do motor não deixa mais ~1 GB por execução na pasta temporária |
| 0.1.38 | b8abcc3 | ranking de gemas testa pares de skills liberadas no nível (ex.: Centelha + Parede de Fogo): parceira na build, caixas da Configuração do PoB dela ligadas, ganho de DPS, suposição, custo de mana e spirit |
| 0.1.39 | este commit | atalhos do app (janela, limpar, ajuste, atualizar) registrados no Windows sempre que o jogo está em foco, sem depender da escuta do teclado; trocar um atalho nas Configurações registra a tecla nova na hora e solta a velha (antes a tecla nova só valia depois de sair e voltar ao modo plano B); mesma tecla vista pela escuta e pelo Windows vale uma vez só |
