// Teste de fumaça do app aberto (Electron de verdade, tela virtual no Linux).
// Percorre os caminhos principais e falha se algum travar, der erro na tela ou no console.
// Uso: npx electron-vite build && xvfb-run -a node scripts/fumaca.cjs [pasta de saída]
// Precisa do Playwright (require('playwright')) e do motor de desenvolvimento (npm run engine:setup).
// Não chama sites de fora: Preços só abre a aba.
const { _electron } = require('playwright')
const fs = require('fs')
const path = require('path')

const APP = path.resolve(__dirname, '..')
const OUT = path.resolve(process.argv[2] || path.join(APP, 'relatorios', 'fumaca'))
const XML = path.join(APP, 'tests/fixtures/build-a.xml')
const FIX = path.join(APP, 'tests/fixtures/ctrlc-ptbr')
// itens do jogo copiados com Ctrl+C (cliente pt-BR); a maça é da 0.5 e só pode dar aviso de diferença, não erro
const ITENS = ['02-raro-elmo.txt', '05-raro-luvas.txt', '06-raro-botas.txt', '08-raro-anel.txt', '10-raro-amuleto.txt', '03-raro-cetro.txt', '01-unico-maca.txt', '11-magico-frasco.txt']
fs.mkdirSync(OUT, { recursive: true })

const passos = []
const erros = []
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function passo(nome, ok, detalhe) {
  passos.push({ nome, ok, detalhe })
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${nome}${detalhe ? ' · ' + detalhe : ''}`)
}

;(async () => {
  const home = fs.mkdtempSync('/tmp/fumaca-home-')
  const app = await _electron.launch({
    executablePath: path.join(APP, 'node_modules/electron/dist/electron'),
    args: [APP, '--no-sandbox'], cwd: APP, env: { ...process.env, HOME: home }
  })
  app.process().stderr?.on('data', (d) => { const s = String(d); if (/Uncaught|UnhandledPromiseRejection|TypeError|ReferenceError/.test(s)) erros.push('processo principal: ' + s.trim().slice(0, 400)) })
  const vigiar = (w, nome) => {
    w.on('pageerror', (e) => erros.push(`${nome}: ${e.message}`))
    w.on('console', (m) => { if (m.type() === 'error') erros.push(`${nome} console: ${m.text().slice(0, 400)}`) })
  }
  await app.firstWindow()
  let w
  for (let i = 0; i < 60 && !w; i++) { w = app.windows().find((x) => x.url().includes('index.html')); if (!w) await sleep(500) }
  passo('janela principal abre', !!w)
  if (!w) throw new Error('sem janela principal')
  vigiar(w, 'janela principal')
  for (const x of app.windows()) if (x !== w) vigiar(x, 'overlay')
  await w.setViewportSize({ width: 1400, height: 900 })
  await app.evaluate(({ dialog, BrowserWindow }, a) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [a] })
    globalThis.__selos = []
    for (const bw of BrowserWindow.getAllWindows()) {
      const orig = bw.webContents.send.bind(bw.webContents)
      bw.webContents.send = (ch, p) => {
        if (ch === 'seal:show') globalThis.__selos.push(p)
        return orig(ch, p)
      }
    }
  }, XML)

  // avaliações chegam na janela principal pelo mesmo canal que a tela usa
  await w.evaluate(() => { window.__avaliacoes = []; window.app.onEvaluation((r) => window.__avaliacoes.push(r)) })
  // motor pronto
  let st
  for (let i = 0; i < 120; i++) { st = await w.evaluate(() => window.app.getEngineStatus()); if (st.state === 'pronto' || st.state === 'erro') break; await sleep(1000) }
  passo('motor do PoB fica pronto', st && st.state === 'pronto', st && st.state)
  await w.screenshot({ path: path.join(OUT, '01-inicio.png') })

  // importar a build pelo arquivo (o mesmo botão que a pessoa usa)
  await w.locator('nav.tabs button', { hasText: 'Meu personagem' }).first().click()
  await w.locator('button', { hasText: 'Escolher arquivo da build' }).click()
  let resumo = false
  for (let i = 0; i < 90 && !resumo; i++) { await sleep(1000); resumo = await w.locator('body').innerText().then((t) => /NÍVEL \d+/i.test(t) && /DANO\/S/i.test(t)).catch(() => false) }
  passo('importa a build de teste', resumo)
  await w.screenshot({ path: path.join(OUT, '02-meu-personagem.png') })

  // Ctrl+C: o mesmo caminho do texto copiado
  await w.locator('nav.tabs button', { hasText: 'Avaliar itens' }).first().click()
  for (const f of ITENS) {
    // o registro do item anterior pode chegar de novo (bolsa, outros efeitos): vale o primeiro com hora (`at`) nova
    const antes = await w.evaluate(() => window.__avaliacoes.map((x) => x.at))
    const t0 = Date.now()
    await w.evaluate((txt) => window.app.evaluateText(txt), fs.readFileSync(path.join(FIX, f), 'utf8'))
    let r
    for (let i = 0; i < 120 && !r; i++) { r = await w.evaluate((vistos) => { const x = window.__avaliacoes.find((y) => !vistos.includes(y.at)); return x && { ok: x.ok, error: x.error, mismatches: x.mismatches } }, antes); if (!r) await sleep(500) }
    const ok = !!r && r.ok === true
    passo(`Ctrl+C ${f}`, ok, r ? `${r.ok ? 'avaliado' : 'erro: ' + r.error} em ${Date.now() - t0} ms${r.mismatches?.length ? ` · ${r.mismatches.length} diferença(s) jogo x PoB` : ''}` : 'sem resposta em 60 s')
  }
  const selos = await app.evaluate(() => globalThis.__selos)
  passo('selo do overlay aparece para cada item', selos.length >= ITENS.length, `${selos.length} selos; vereditos: ${[...new Set(selos.map((s) => s.verdict))].join(', ')}`)
  passo('nenhum selo de erro', !selos.some((s) => s.verdict === 'erro'), selos.filter((s) => s.verdict === 'erro').map((s) => s.lines?.[0]).join(' | '))
  await w.screenshot({ path: path.join(OUT, '03-avaliar-itens.png'), fullPage: true })

  // overlay com o último selo e a janela de análise
  const ov = app.windows().find((x) => x.url().includes('overlay'))
  if (ov) {
    await ov.setViewportSize({ width: 1400, height: 1000 })
    await app.evaluate(({ BrowserWindow }) => {
      const bw = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('overlay'))
      const s = globalThis.__selos.at(-1)
      if (s) bw.webContents.send('seal:show', { ...s, x: 900, y: 80, ttlMs: 600000 })
    })
    await sleep(1000)
    await ov.evaluate(() => { document.body.style.background = '#2a2622' })
    await ov.screenshot({ path: path.join(OUT, '04-overlay-selo.png') })
  }
  passo('janela do overlay existe', !!ov)

  // todas as abas abrem sem erro
  const abas = ['Início', 'Criar build', 'Preços', 'Configurações', 'Diagnóstico']
  for (const a of abas) {
    const n = erros.length
    await w.locator('nav.tabs button', { hasText: a }).first().click()
    await sleep(1500)
    passo(`aba ${a} abre sem erro`, erros.length === n)
  }
  await w.locator('nav.tabs button', { hasText: 'Avançado' }).first().click()
  // filtro de loot pela build importada (só bases, sem medir os mods)
  await w.locator('nav.tabs.sub button', { hasText: 'Filtro de loot' }).first().click()
  await w.locator('.filtro label', { hasText: 'Procurar também pelos mods' }).locator('input').uncheck()
  await w.locator('.filtro button', { hasText: 'Gerar filtro' }).click()
  const filtro = await w.locator('.filtro button', { hasText: 'Salvar o arquivo' }).waitFor({ timeout: 60000 }).then(() => true, () => false)
  passo('gera o filtro de loot da build', filtro)
  await w.screenshot({ path: path.join(OUT, '07-filtro-de-loot.png') })
  for (const a of ['Dano e defesa', 'Gemas', 'Atributos', 'Otimizador', 'Montar build', 'Árvore', 'Craft', 'Condições', 'Calibração', 'Patch do jogo', 'Evolução', 'Critérios']) {
    const n = erros.length
    await w.locator('nav.tabs.sub button', { hasText: a }).first().click()
    await sleep(2500)
    passo(`aba ${a} abre sem erro`, erros.length === n)
    await w.screenshot({ path: path.join(OUT, `05-${a.replace(/\W+/g, '-').toLowerCase()}.png`) })
  }
  await w.locator('nav.tabs button', { hasText: 'Seguir um guia' }).first().click()
  await sleep(1500)
  await w.screenshot({ path: path.join(OUT, '06-seguir-guia.png') })

  passo('nenhum erro no console nem na tela', erros.length === 0, erros.slice(0, 5).join(' || '))
  await app.close()
})()
  .catch((e) => passo('execução do teste', false, String(e && e.stack || e).slice(0, 600)))
  .finally(() => {
    const falhas = passos.filter((p) => !p.ok)
    const md = `# Teste de fumaça: ${falhas.length ? 'FALHOU' : 'OK'}\n\n${new Date().toISOString()}\n\n| Passo | Resultado | Detalhe |\n|---|---|---|\n${passos.map((p) => `| ${p.nome} | ${p.ok ? 'ok' : '**falha**'} | ${(p.detalhe || '').replace(/\|/g, '/').replace(/\n/g, ' ')} |`).join('\n')}\n\n${erros.length ? '## Erros\n\n' + erros.map((e) => '- ' + e.replace(/\n/g, ' ')).join('\n') + '\n' : ''}`
    fs.writeFileSync(path.join(OUT, 'resultado.md'), md)
    console.log(`resultado: ${path.join(OUT, 'resultado.md')}`)
    process.exit(falhas.length ? 1 : 0)
  })
