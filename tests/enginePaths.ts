import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { EnginePaths } from '../src/main/engine/EngineProcess'

const root = resolve(__dirname, '..')

/**
 * Motor usado nos testes:
 * - POE2APP_ENGINE_DIR=build/engine -> o motor exatamente como vai no instalador (CI no Windows);
 * - senão, o vendor/ do desenvolvimento (Linux).
 */
export function testEnginePaths(): EnginePaths {
  const dir = process.env['POE2APP_ENGINE_DIR']
  if (dir) {
    const base = resolve(root, dir)
    const win = process.platform === 'win32'
    return {
      luajit: join(base, win ? 'luajit.exe' : 'luajit'),
      pobSrc: join(base, 'pob', 'src'),
      bridge: join(base, 'bridge.lua'),
      luaCPath: join(base, win ? '?.dll' : '?.so')
    }
  }
  return {
    luajit: resolve(root, 'vendor/luajit/src/luajit'),
    pobSrc: resolve(root, 'vendor/pob/src'),
    bridge: resolve(root, 'engine/bridge.lua'),
    luaCPath: resolve(root, 'vendor/luamods/?.so')
  }
}

export const hasTestEngine = (): boolean => {
  const p = testEnginePaths()
  return existsSync(p.luajit) && existsSync(p.pobSrc)
}
