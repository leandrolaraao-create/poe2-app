#!/usr/bin/env bash
# Nível da área onde o jogo dá cada recompensa de missão (docs/FONTES.md item 20). Só confere: imprime a tabela para
# comparar com C2.MISSOES_026 e C2.MISSOES_101 do engine/bridge.lua.
# Uso: bash scripts/missoes/gerar.sh <pasta de trabalho> <versão do jogo, ex. 1.0.1.2.2>
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$1"; cd "$1"
cat > config.json <<JSON
{"patch":"$2","translations":["English"],"tables":[
{"name":"QuestFlags","columns":["Id"]},{"name":"Quest","columns":["Id","Act","Name"]},
{"name":"QuestStates","columns":["Quest","Order","Text","WorldArea"]},
{"name":"MapPins","columns":["Id","Name","WorldArea","QuestFlags1","QuestFlags2","QuestFlags3"]},
{"name":"WorldAreas","columns":["Id","Name","Act","AreaLevel"]}]}
JSON
npx --yes pathofexile-dat@16.1.1
python3 -I "$AQUI/conferir.py" tables/English
