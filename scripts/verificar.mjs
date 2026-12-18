#!/usr/bin/env node
// Verificação completa antes de gerar uma versão: typecheck + suíte inteira, com relatório datado.
// Uso: npm run verificar [-- <pasta do relatório>]   (padrão: ./relatorios)
// É o mesmo que o job "testes-linux" da CI faz; serve para quando a CI não roda ou para conferir antes do push.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const outDir = resolve(process.argv[2] ?? join(root, 'relatorios'))
mkdirSync(outDir, { recursive: true })
const versao = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const git = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' }).stdout.trim()
const commit = git('rev-parse', '--short', 'HEAD')
const sujo = git('status', '--porcelain') !== ''
const agora = new Date()
const carimbo = agora.toISOString().slice(0, 16).replace(/[:T]/g, '-')

function rodar(nome, cmd, args) {
  const t0 = Date.now()
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 256 * 1024 * 1024 })
  const s = Math.round((Date.now() - t0) / 1000)
  console.log(`${r.status === 0 ? 'ok   ' : 'FALHA'} ${nome} (${s} s)`)
  return { ok: r.status === 0, s, saida: `${r.stdout ?? ''}${r.stderr ?? ''}` }
}

const tc = rodar('typecheck', 'npm', ['run', '-s', 'typecheck'])
const json = join(outDir, `.vitest-${carimbo}.json`)
const vt = rodar('testes', 'npx', ['vitest', 'run', '--reporter=default', '--reporter=json', `--outputFile.json=${json}`])

let total = 0, passaram = 0, falhas = [], pulados = 0
if (existsSync(json)) {
  const r = JSON.parse(readFileSync(json, 'utf8'))
  total = r.numTotalTests; passaram = r.numPassedTests; pulados = r.numPendingTests + (r.numTodoTests ?? 0)
  for (const f of r.testResults) for (const t of f.assertionResults) {
    if (t.status === 'failed') falhas.push(`- \`${f.name.replace(root + '/', '')}\` › ${t.fullName}\n  ${String(t.failureMessages?.[0] ?? '').split('\n')[0]}`)
  }
  rmSync(json)
}

const verde = tc.ok && vt.ok
const md = `# Verificação ${verde ? 'VERDE' : 'VERMELHA'}: ${versao} (${commit}${sujo ? ', com mudanças não salvas no git' : ''})

${agora.toISOString()} · ${process.platform}

| Etapa | Resultado | Tempo |
|---|---|---|
| typecheck | ${tc.ok ? 'ok' : 'falha'} | ${tc.s} s |
| testes | ${passaram} de ${total} passaram${pulados ? `, ${pulados} pulados` : ''} | ${vt.s} s |

${falhas.length ? `## Falhas\n\n${falhas.join('\n')}\n` : ''}${tc.ok ? '' : `## Typecheck\n\n\`\`\`\n${tc.saida.slice(-4000)}\n\`\`\`\n`}`
const arq = join(outDir, `verificacao-${versao}-${carimbo}.md`)
writeFileSync(arq, md)
console.log(`relatório: ${arq}`)
process.exit(verde ? 0 : 1)
