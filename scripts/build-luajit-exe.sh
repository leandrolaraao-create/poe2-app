#!/usr/bin/env bash
# Gera o luajit.exe do Windows ligado ao lua51.dll que o próprio PoB distribui (pasta runtime/).
# O luajit.exe precisa ser do MESMO commit do LuaJIT do lua51.dll (o nome de um símbolo leva a versão).
# PoB 97b8e1d -> lua51.dll "LuaJIT 2.1.1784580905" -> commit 2460b3ff (20/07/2026).
# Uso: CC=x86_64-w64-mingw32-gcc scripts/build-luajit-exe.sh   (no Windows: CC=gcc, com MinGW)
set -euo pipefail
LUAJIT_WIN_COMMIT=2460b3ff93a1c955de3d62cfc825de7d68dc272e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CC="${CC:-x86_64-w64-mingw32-gcc}"
SRC="$ROOT/vendor/luajit-win"
OUT="$ROOT/vendor/win"
DLL="$ROOT/vendor/pob/runtime/lua51.dll"
[ -f "$DLL" ] || { echo "rode antes: npm run engine:setup (falta $DLL)"; exit 1; }
if [ ! -d "$SRC/.git" ]; then git clone -q https://github.com/LuaJIT/LuaJIT.git "$SRC"; fi
git -C "$SRC" fetch -q origin "$LUAJIT_WIN_COMMIT" 2>/dev/null || git -C "$SRC" fetch -q origin
git -C "$SRC" checkout -q "$LUAJIT_WIN_COMMIT"
git -C "$SRC" log -1 --format=%ct > "$SRC/.relver"
# luajit.h é gerado pelo build do LuaJIT; só ele é preciso daqui.
HOST_CC="${HOST_CC:-cc}"
make -C "$SRC/src" -s HOST_CC="$HOST_CC" luajit.h >/dev/null
want=$(grep -o 'luaJIT_version_2_1_[0-9]*' "$SRC/src/luajit.h" | head -1)
grep -q "$want" "$DLL" || { echo "lua51.dll do PoB não é a versão $want: ajuste LUAJIT_WIN_COMMIT"; exit 1; }
mkdir -p "$OUT"
"$CC" -O2 -o "$OUT/luajit.exe" "$SRC/src/luajit.c" "$DLL"
echo "ok: $OUT/luajit.exe ($want)"
