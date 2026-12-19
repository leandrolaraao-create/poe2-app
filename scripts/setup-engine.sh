#!/usr/bin/env bash
# Baixa e compila o motor para desenvolvimento (Linux/macOS).
# No Windows o instalador (etapa 8) leva o luajit.exe pronto.
# Versões fixas: trocar aqui é a única forma de atualizar o motor no desenvolvimento.
# POB_REF=<tag ou commit> troca só para a checagem semanal da versão nova do PoB (.github/workflows/pob-novo.yml).
# Trocar o PoB fixo: só depois de os números de referência passarem (tests/golden.test.ts) e entrar em engine/pob-aprovado.json.
set -euo pipefail
# 19/12/2026 (branch à parte, aguarda OK do Leandro): "PoB + PRs abertos #2846/#2726".
#   Base = cabeça do PR #2726 (únicos da 1.0), que já traz o dev de 18/12 (2e216b11f).
#   Por cima, o PR #2846 (empalamento da 1.0) em engine/pob-patches/pr2846-impale.patch (3 conflitos resolvidos à mão, só junção).
#   Sai quando o PoB juntar os dois PRs: volta a ser um commit do dev/main e o patch é apagado.
#   Antes: 18719539 (main de 17/12, depois da v0.26.0); antes 868135a (12/12).
POB_COMMIT="${POB_REF:-bf2e0f6cca47748e9c5a5f947496909938b69ca1}"
POB_PR_REFS="pull/2726/head" # de onde buscar o commit acima (cabeça de PR não está em branch do PoB)
# a checagem semanal (POB_REF) testa o PoB puro, sem patch
if [ -n "${POB_REF:-}" ]; then POB_PATCHES=""; else POB_PATCHES="pr2846-impale.patch"; fi
POB_LABEL="PoB + PRs abertos #2846/#2726"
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
if [ -d "$V/pob/.git" ]; then git -C "$V/pob" reset -q --hard; git -C "$V/pob" clean -qfd; fi
if [ ! -d "$V/pob/.git" ]; then git clone -q https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "$V/pob"; fi
git -C "$V/pob" fetch -q --depth 1 origin "$POB_COMMIT" 2>/dev/null || git -C "$V/pob" fetch -q origin "$POB_PR_REFS" 2>/dev/null || git -C "$V/pob" fetch -q origin
git -C "$V/pob" checkout -q "$POB_COMMIT"
rm -f "$V/pob/src/POE2APP-MOTOR.txt"
if [ -n "$POB_PATCHES" ]; then
  for p in $POB_PATCHES; do git -C "$V/pob" apply --whitespace=nowarn "$ROOT/engine/pob-patches/$p"; done
  # a ponte lê este arquivo e mostra no app que o motor não é um PoB lançado
  printf '%s\n' "$POB_LABEL" > "$V/pob/src/POE2APP-MOTOR.txt"
fi
echo "motor pronto: $V/luajit/src/luajit + $V/pob (PoB $POB_COMMIT${POB_PATCHES:+ + $POB_PATCHES})"
