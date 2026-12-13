#!/usr/bin/env bash
# Baixa e compila o motor para desenvolvimento (Linux/macOS).
# No Windows o instalador (etapa 8) leva o luajit.exe pronto.
# Versões fixas: trocar aqui é a única forma de atualizar o motor no desenvolvimento.
# POB_REF=<tag ou commit> troca só para a checagem semanal da versão nova do PoB (.github/workflows/pob-novo.yml).
# Trocar o PoB fixo: só depois de os números de referência passarem (tests/golden.test.ts) e entrar em engine/pob-aprovado.json.
set -euo pipefail
POB_COMMIT="${POB_REF:-868135ae474ee4014a32e3bd6a4a1d7a6e1ad4e9}" # main de 12/12/2026, depois do "1.0 Export" (a release v0.25.0 ainda tem gemas da 0.5)
LUAJIT_COMMIT=b82d612fe6d4d9901e63cb9fb9d7ddd201b03180
LUAUTF8_COMMIT=a845c5b7f89995b7e1f10e34608fd2fa37ea9d87

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
V="$ROOT/vendor"
mkdir -p "$V"

fetch() { # url dir commit
  if [ ! -d "$2/.git" ]; then git clone -q "$1" "$2"; fi
  git -C "$2" fetch -q --depth 1 origin "$3" 2>/dev/null || git -C "$2" fetch -q origin
  git -C "$2" checkout -q "$3"
}

fetch https://github.com/LuaJIT/LuaJIT.git "$V/luajit" "$LUAJIT_COMMIT"
make -C "$V/luajit" -j"$(nproc 2>/dev/null || echo 2)" -s >/dev/null
fetch https://github.com/starwing/luautf8.git "$V/luautf8" "$LUAUTF8_COMMIT"
mkdir -p "$V/luamods"
gcc -O2 -shared -fPIC -I"$V/luajit/src" "$V/luautf8/lutf8lib.c" -o "$V/luamods/lua-utf8.so"
fetch https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$V/pob" "$POB_COMMIT"
echo "motor pronto: $V/luajit/src/luajit + $V/pob (PoB $POB_COMMIT)"
