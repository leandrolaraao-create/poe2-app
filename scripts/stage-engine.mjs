// Monta build/engine/ com tudo que o motor precisa no Windows, no mesmo layout que o app instalado usa
// (src/main/engine/paths.ts): luajit.exe, lua51.dll, lua-utf8.dll, bridge.lua e o PoB (src/ + runtime/lua/).
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

const root = resolve(import.meta.dirname, '..')
const out = join(root, 'build', 'engine')
const pob = join(root, 'vendor', 'pob')
const need = [join(root, 'vendor', 'win', 'luajit.exe'), join(pob, 'runtime', 'lua51.dll'), join(pob, 'runtime', 'lua-utf8.dll'), join(pob, 'src')]
for (const f of need) if (!existsSync(f)) { console.error('faltando:', f); process.exit(1) }
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
cpSync(need[0], join(out, 'luajit.exe'))
cpSync(need[1], join(out, 'lua51.dll'))
cpSync(need[2], join(out, 'lua-utf8.dll'))
cpSync(join(root, 'engine', 'bridge.lua'), join(out, 'bridge.lua'))
cpSync(join(root, 'engine', 'partes-skills.json'), join(out, 'partes-skills.json'))
cpSync(join(root, 'engine', 'unicos-complemento.json'), join(out, 'unicos-complemento.json'))
// build real usada no autoteste das atualizações do motor
cpSync(join(root, 'tests', 'fixtures', 'build-a.xml'), join(out, 'selftest.xml'))
// Sem as imagens da árvore e da interface: o motor sem interface não desenha nada (~350 MB a menos no instalador).
const IMAGE = /\.(png|jpe?g|dds|zst|webp)$/i
cpSync(join(pob, 'src'), join(out, 'pob', 'src'), { recursive: true, filter: (f) => !IMAGE.test(f) })
cpSync(join(pob, 'runtime', 'lua'), join(out, 'pob', 'runtime', 'lua'), { recursive: true })
cpSync(join(pob, 'manifest.xml'), join(out, 'pob', 'manifest.xml'))
cpSync(join(pob, 'LICENSE.md'), join(out, 'pob', 'LICENSE.md'))
const commit = execFileSync('git', ['-C', pob, 'rev-parse', 'HEAD']).toString().trim()
writeFileSync(join(out, 'engine.json'), JSON.stringify({ pobCommit: commit, builtAt: new Date().toISOString() }, null, 2))
console.log('motor montado em', out, 'PoB', commit)
