# PoE2 App

App desktop para Path of Exile 2: aperte uma tecla num item e veja quanto ele muda o **seu** DPS, vida, ES e resistências, calculado pelo motor real do Path of Building PoE2.

Plano completo, fases e regras: `planejamento-app.md` (pasta do projeto). Esta é a **Fase 1 (MVP)**.

## Regras que o código segue
- **Zero suposição**: dados só dos arquivos do jogo (via PoB), da API oficial da GGG e do texto do Ctrl+C. Sem dado, a tela diz "sem dado".
- **Uma ação por tecla**: o app nunca simula cliques ou teclas no jogo, nunca move nem descarta itens, nunca lê memória do jogo. Tecla segurada conta uma vez.
- **Motor não reimplementado**: o Path of Building PoE2 (MIT) roda sem interface em processo separado (LuaJIT), falando JSON por stdin/stdout.

## Estrutura
```
src/main       processo principal do Electron (motor, tecla global, overlay)
src/preload    ponte segura entre o principal e a interface
src/renderer   interface em Vue 3 (português)
src/shared     tipos compartilhados
engine/        ponte Lua que roda dentro do LuaJIT com o PoB
scripts/       preparação do ambiente de desenvolvimento
tests/         testes automáticos (vitest)
```

## Desenvolvimento
```bash
npm install
npm run engine:setup   # baixa e compila LuaJIT + PoB nas versões fixas (Linux/macOS)
npm test
npm run dev
```
