#!/usr/bin/env bash
# Fase 14 (alerta de patch): junta numa pasta tudo o que é preciso para comparar uma versão do jogo com outra.
# Uso: bash scripts/patch/gerar.sh <pasta de saída> <versão do jogo, ex. 1.0.1.2.2> <commit do PoB> [catalogo-interacoes]
# Rode uma vez para a versão velha e outra para a nova; depois: python3 -I scripts/patch/comparar.py <velha> <nova> <saida.json> <relatorio.md>
# Precisa de `npm run engine:setup` (luajit e luautf8). Só baixa e lê: o servidor de patch da GGG e o repositório do PoB.
set -euo pipefail
R="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$1"; OUT="$(cd "$1" && pwd)"; JOGO="$2"; POBREF="$3"; CAT="${4:-/mnt/project-files/catalogo-interacoes}"
LUA="$R/vendor/luajit/src/luajit"; export LUAMODS_DIR="$R/vendor/luamods"

# 1. tabelas oficiais do jogo
node -e 'const f=require("fs");const c=JSON.parse(f.readFileSync(process.argv[1]));f.writeFileSync(process.argv[2],JSON.stringify({patch:process.argv[3],...c}))' "$R/scripts/patch/tabelas.json" "$OUT/config.json" "$JOGO"
# o servidor às vezes responde 404 para um pedaço que existe (e apaga as versões antigas): tenta de novo; o que já veio fica no .cache
for i in 1 2 3 4 5 6; do
  ( cd "$OUT" && npx --yes pathofexile-dat@16.1.1 2>&1 | grep -v "Loading from\|Exporting" ) || true
  [ -f "$OUT/files/Metadata@PassiveSkillGraph.psg" ] && [ -f "$OUT/tables/English/ShieldTypes.json" ] && break
  sleep 5
done
[ -f "$OUT/tables/English/ShieldTypes.json" ] || { echo "não deu para baixar as tabelas de $JOGO"; exit 1; }

# 2. PoB daquele patch, com a foto dos textos
if [ ! -d "$OUT/pob/.git" ]; then git clone -q --filter=blob:none --no-checkout https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$OUT/pob"; fi
git -C "$OUT/pob" checkout -q "$POBREF"
export POB_DIR="$OUT/pob"
cd "$OUT/pob/src"
"$LUA" "$R/scripts/patch/foto-dados.lua" "$OUT/foto.json" 2>&1 | grep "foto pronta"
printf '{"jogo":"%s","pob":"%s","pobVersao":"%s"}\n' "$JOGO" "$(git rev-parse HEAD)" "$(sed -n 's/.*<Version number="\([^"]*\)".*/\1/p' ../manifest.xml)" > "$OUT/versao.json"

# 3. grafo de condições daquela versão, com o mesmo teste no PoB do catálogo
D="$OUT/dados"; mkdir -p "$D"
"$LUA" "$CAT/extrair.lua" "$D/bruto.json" >/dev/null 2>&1
catalogo() { python3 -I "$CAT/gerar.py" "$D/bruto.json" "$R/data/trade2" "$R/src/shared/data/gem-names-ptbr.json" "$R/src/shared/data/node-names-ptbr.json" "$D" >/dev/null; }
REVISAO="$CAT/revisao-manual.json" catalogo
python3 -I "$CAT/casos.py" "$D/catalogo.json" "$D/bruto.json" "$D/casos-pob-arvore-itens.json"
mv "$D/casos-pob-arvore-itens-gemas.json" "$D/casos-pob-gemas.json"
"$LUA" "$CAT/verificar.lua" "$D/casos-pob-arvore-itens.json" "$D/teste-arvore-itens.json" "$CAT"/builds-teste/*.xml >"$D/teste1.log" 2>&1 &
"$LUA" "$CAT/verificar-gemas.lua" "$D/casos-pob-gemas.json" "$D/teste-gemas.json" >"$D/teste2.log" 2>&1
wait
REVISAO="$CAT/revisao-manual.json" TESTES="$D/teste-arvore-itens.json:$D/teste-gemas.json" catalogo
python3 -I "$R/scripts/condicoes-app.py" "$D" "$(git rev-parse --short HEAD)" "$OUT/condicoes.json"
echo "pronto: $OUT"
