import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { EnginePaths } from './EngineProcess'

/**
 * Onde está o motor.
 * - Desenvolvimento: vendor/ preparado por `npm run engine:setup`.
 * - App instalado (etapa 8): resources/engine/ dentro do instalador.
 * Variáveis POE2APP_LUAJIT / POE2APP_POB_SRC permitem apontar para outro lugar (diagnóstico).
 */
export function resolveEnginePaths(appRoot: string, resourcesPath?: string): EnginePaths | undefined {
  const isWin = process.platform === 'win32'
  const candidates: EnginePaths[] = []
  if (process.env['POE2APP_LUAJIT'] && process.env['POE2APP_POB_SRC']) {
    candidates.push({
      luajit: process.env['POE2APP_LUAJIT'],
      pobSrc: process.env['POE2APP_POB_SRC'],
      bridge: resolve(appRoot, 'engine/bridge.lua'),
      luaCPath: process.env['POE2APP_LUA_CPATH']
    })
  }
  if (resourcesPath) {
    const base = join(resourcesPath, 'engine')
    candidates.push({
      luajit: join(base, isWin ? 'luajit.exe' : 'luajit'),
      pobSrc: join(base, 'pob', 'src'),
      bridge: join(base, 'bridge.lua'),
      luaCPath: join(base, isWin ? '?.dll' : '?.so')
    })
  }
  candidates.push({
    luajit: resolve(appRoot, 'vendor/luajit/src', isWin ? 'luajit.exe' : 'luajit'),
    pobSrc: resolve(appRoot, 'vendor/pob/src'),
    bridge: resolve(appRoot, 'engine/bridge.lua'),
    luaCPath: resolve(appRoot, 'vendor/luamods', isWin ? '?.dll' : '?.so')
  })
  return candidates.find((c) => existsSync(c.luajit) && existsSync(c.pobSrc) && existsSync(c.bridge))
}
