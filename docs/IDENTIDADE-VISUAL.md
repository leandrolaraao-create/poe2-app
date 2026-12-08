# Identidade visual

Escolhida pelo Leandro em 2026-12-08: ícone **Gema lapidada**. Prancha com as propostas, paleta e componentes do overlay: https://claude.ai/artifact/QAxVZjeruJfTZGYZEQ1SQV

Arte original. Não usa nome, logo, fonte nem arte da GGG.

## Arquivos
- `build-resources/icon.ico`: ícone do instalador e do .exe (16, 24, 32, 48, 64, 128, 256 px). O electron-builder pega sozinho porque `buildResources` aponta para `build-resources/`.
- `build-resources/icon.png`: 512 px.
- `resources/icon/gema.svg`: arte completa (48 px para cima).
- `resources/icon/gema-pequena.svg`: versão simplificada para 16 a 32 px (sem as marcas de runa, borda mais grossa). As camadas 16, 24 e 32 do .ico vêm dela.
- `resources/icon/icon-{16,32,256}.png`: para bandeja e `BrowserWindow.icon`.
- `src/renderer/src/theme/tokens.css`: cores, fontes e raios como variáveis CSS.
- `src/renderer/src/theme/fonts/`: Cinzel 600/700 e Inter 400/500/600, subconjunto latino (cobre acentos do português), SIL OFL 1.1.

## Regras
- Cinzel só em títulos e nomes curtos; números sempre em Inter com `font-variant-numeric: tabular-nums`.
- Corpo 14 px na janela, 13 px mínimo no overlay.
- Cantos 4 px, borda 1 px `--bronze`; `--ouro` só no elemento em foco.
- Overlay em `--overlay-bg`, sem sombra larga.
- Toda variação leva ▲ ou ▼ e o número; a cor só reforça (daltonismo).
- "Sem dado" sempre escrito, em `--sem-dado`.
- Rank em cima dos itens: 1º ouro cheio, 2º contorno de ouro, demais pedra, traço = sem dado.

## Falta (depois das PRs da fase 1)
- Importar `tokens.css` em `main.ts` e no overlay, e trocar as cores de `Seal.vue`, `Panel.vue`, `EvaluationCard.vue` e `App.vue`.
- `icon` no `BrowserWindow` da janela principal.
- `productName` ainda é "PoE2 App": trocar por um nome próprio quando o Leandro escolher.
