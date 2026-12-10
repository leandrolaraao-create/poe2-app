import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compareVersions, EngineUpdater } from '../src/main/engine/EngineUpdater'
import { hasTestEngine, testEnginePaths } from './enginePaths'

describe('versões', () => {
  it('compara número a número', () => {
    expect(compareVersions('v0.24.0', '0.23.1')).toBe(1)
    expect(compareVersions('0.23.1', '0.23.1')).toBe(0)
    expect(compareVersions('0.9.10', '0.23.1')).toBe(-1)
  })
})

const root = resolve(__dirname, '..')
const xml = readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8')

/** Um "tarball do GitHub" feito do PoB local, com a pasta raiz que o GitHub põe. */
function fakeTarball(version: string): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'pobtar-'))
  const pob = resolve(root, 'vendor/pob')
  execFileSync('git', ['-C', pob, 'archive', '--prefix=Owner-Repo-abc123/', '-o', join(dir, 'p.tar.gz'), 'HEAD', 'src', 'runtime/lua', 'manifest.xml', 'LICENSE.md'])
  // troca a versão no manifest para simular uma versão nova
  execFileSync('bash', ['-c', `cd ${dir} && mkdir x && tar -xzf p.tar.gz -C x && sed -i 's/<Version number="[^"]*"/<Version number="${version}"/' x/Owner-Repo-abc123/manifest.xml && tar -czf p2.tar.gz -C x Owner-Repo-abc123`])
  const buf = readFileSync(join(dir, 'p2.tar.gz'))
  // cada chamada criava ~1 GB em /tmp e nunca apagava (encheu o disco da nuvem)
  rmSync(dir, { recursive: true, force: true })
  return buf
}

function fakeFetch(tag: string, tar: Buffer): typeof fetch {
  return (async (url: string) => {
    if (url.includes('/releases/latest')) return new Response(JSON.stringify({ tag_name: tag, tarball_url: 'https://example.invalid/t.tar.gz' }))
    return new Response(new Uint8Array(tar))
  }) as unknown as typeof fetch
}

describe.skipIf(!hasTestEngine() || !existsSync(resolve(root, 'vendor/pob/.git')))('atualização do motor (com o PoB local)', () => {
  it('versão nova: baixa, passa no autoteste e vira a ativa', async () => {
    const userDir = mkdtempSync(join(tmpdir(), 'poe2user-'))
    const u = new EngineUpdater({ userDir, bundled: testEnginePaths(), selfTestXml: xml, fetchFn: fakeFetch('v9.0.0', fakeTarball('9.0.0')) })
    const r = await u.checkAndUpdate()
    expect(r).toMatchObject({ status: 'atualizado', to: '9.0.0' })
    expect(u.currentVersion()).toBe('9.0.0')
    expect(existsSync(join(u.currentPaths().pobSrc, 'HeadlessWrapper.lua'))).toBe(true)
  }, 120000)

  it('já está na última: não baixa', async () => {
    const userDir = mkdtempSync(join(tmpdir(), 'poe2user-'))
    let downloads = 0
    const f = (async (url: string) => { if (!url.includes('releases')) downloads++; return new Response(JSON.stringify({ tag_name: 'v0.23.1', tarball_url: 'x' })) }) as unknown as typeof fetch
    const u = new EngineUpdater({ userDir, bundled: testEnginePaths(), selfTestXml: xml, fetchFn: f })
    expect((await u.checkAndUpdate()).status).toBe('ja-na-ultima')
    expect(downloads).toBe(0)
  })

  it('pacote quebrado: falha e mantém o motor de fábrica', async () => {
    const userDir = mkdtempSync(join(tmpdir(), 'poe2user-'))
    const u = new EngineUpdater({ userDir, bundled: testEnginePaths(), selfTestXml: xml, fetchFn: fakeFetch('v9.0.0', Buffer.from('lixo')) })
    const r = await u.checkAndUpdate()
    expect(r.status).toBe('falhou')
    expect(u.active()).toBeUndefined()
    expect(u.currentPaths()).toEqual(testEnginePaths())
  })

  it('versão nova que não passou nos testes do app: não baixa e avisa', async () => {
    const userDir = mkdtempSync(join(tmpdir(), 'poe2user-'))
    let downloads = 0
    const f = (async (url: string) => { if (!url.includes('releases')) downloads++; return new Response(JSON.stringify({ tag_name: 'v9.0.0', tarball_url: 'x' })) }) as unknown as typeof fetch
    const u = new EngineUpdater({ userDir, bundled: testEnginePaths(), selfTestXml: xml, fetchFn: f, approved: ['0.24.0'] })
    expect(await u.checkAndUpdate()).toMatchObject({ status: 'nao-aprovada', to: '9.0.0' })
    expect(downloads).toBe(0)
  })

  it('versão baixada antes da trava e não aprovada: fica de lado, usa a do instalador', async () => {
    const userDir = mkdtempSync(join(tmpdir(), 'poe2user-'))
    const livre = new EngineUpdater({ userDir, bundled: testEnginePaths(), selfTestXml: xml, fetchFn: fakeFetch('v9.0.0', fakeTarball('9.0.0')) })
    expect((await livre.checkAndUpdate()).status).toBe('atualizado')
    const travado = new EngineUpdater({ userDir, bundled: testEnginePaths(), selfTestXml: xml, approved: ['0.24.0'] })
    expect(travado.active()).toBeUndefined()
    expect(travado.ignoredVersion()).toBe('9.0.0')
    expect(travado.currentPaths()).toEqual(testEnginePaths())
  }, 120000)
})
