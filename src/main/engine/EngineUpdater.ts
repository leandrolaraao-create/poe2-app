// Atualização automática do motor (plano: "quando o PoB lança uma versão nova, o app baixa sozinho o motor").
// Etapa de base (09/12): só versão aprovada nos números de referência (engine/pob-aprovado.json) é baixada ou usada.
// Só os arquivos Lua do PoB são trocados (src/, runtime/lua/, manifest.xml). O luajit.exe e as DLLs continuam os do
// instalador. Uma versão nova só vira a ativa depois de passar no autoteste; se falhar, fica a anterior.

import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { x as untar } from 'tar'
import { EngineProcess, type EnginePaths } from './EngineProcess'

export const POB_REPO = 'PathOfBuildingCommunity/PathOfBuilding-PoE2'
export const RELEASES_URL = `https://api.github.com/repos/${POB_REPO}/releases/latest`

export interface ActiveEngine {
  version: string
  /** pasta com src/ e runtime/lua/ */
  dir: string
  installedAt: string
}

export interface UpdateResult {
  status: 'atualizado' | 'ja-na-ultima' | 'falhou' | 'nao-aprovada'
  from?: string
  to?: string
  error?: string
}

/** "0.23.1" > "0.9.10"? Compara número a número. */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map(Number)
  const pb = b.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return Math.sign(d)
  }
  return 0
}

export function readManifestVersion(pobDir: string): string | undefined {
  const f = join(pobDir, 'manifest.xml')
  if (!existsSync(f)) return undefined
  return readFileSync(f, 'utf8').match(/<Version number="([^"]+)"/)?.[1]
}

export interface UpdaterDeps {
  /** pasta de dados do usuário (ex.: %APPDATA%/PoE2 App) */
  userDir: string
  /** motor do instalador (luajit, DLLs, bridge, PoB de fábrica) */
  bundled: EnginePaths
  /** build usada no autoteste */
  selfTestXml: string
  fetchFn?: typeof fetch
  userAgent?: string
  /** versões do PoB aprovadas nos números de referência; ausente = qualquer uma (só em teste) */
  approved?: string[]
}

export class EngineUpdater {
  private readonly root: string
  private readonly fetchFn: typeof fetch

  constructor(private readonly deps: UpdaterDeps) {
    this.root = join(deps.userDir, 'engine')
    this.fetchFn = deps.fetchFn ?? fetch
  }

  /** Motor atualizado ativo, se houver e ainda existir. */
  active(): ActiveEngine | undefined {
    const f = join(this.root, 'active.json')
    if (!existsSync(f)) return undefined
    try {
      const a = JSON.parse(readFileSync(f, 'utf8')) as ActiveEngine
      // versão baixada antes da trava, ainda não aprovada: fica de lado (usa a do instalador)
      if (!this.isApproved(a.version)) return undefined
      return existsSync(join(a.dir, 'src', 'HeadlessWrapper.lua')) ? a : undefined
    } catch {
      return undefined
    }
  }

  isApproved(version: string): boolean {
    return !this.deps.approved || this.deps.approved.some((v) => compareVersions(v, version) === 0)
  }

  /** Versão baixada antes, que o app deixou de lado por não estar aprovada. */
  ignoredVersion(): string | undefined {
    const f = join(this.root, 'active.json')
    if (!existsSync(f)) return undefined
    try {
      const v = (JSON.parse(readFileSync(f, 'utf8')) as ActiveEngine).version
      return this.isApproved(v) ? undefined : v
    } catch { return undefined }
  }

  /** Caminhos do motor a usar agora: o atualizado (se houver) ou o do instalador. */
  currentPaths(): EnginePaths {
    const a = this.active()
    return a ? { ...this.deps.bundled, pobSrc: join(a.dir, 'src') } : this.deps.bundled
  }

  currentVersion(): string | undefined {
    const a = this.active()
    return a?.version ?? readManifestVersion(join(this.deps.bundled.pobSrc, '..'))
  }

  async checkAndUpdate(): Promise<UpdateResult> {
    const from = this.currentVersion()
    try {
      const res = await this.fetchFn(RELEASES_URL, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': this.deps.userAgent ?? 'poe2-app' } })
      if (!res.ok) return { status: 'falhou', from, error: `GitHub respondeu HTTP ${res.status}` }
      const rel = (await res.json()) as { tag_name?: string; tarball_url?: string }
      if (!rel.tag_name || !rel.tarball_url) return { status: 'falhou', from, error: 'resposta do GitHub sem versão' }
      if (from && compareVersions(rel.tag_name, from) <= 0) return { status: 'ja-na-ultima', from, to: rel.tag_name }
      if (!this.isApproved(rel.tag_name)) return { status: 'nao-aprovada', from, to: rel.tag_name.replace(/^v/, '') }
      return await this.installFromTarball(rel.tarball_url, rel.tag_name, from)
    } catch (err) {
      return { status: 'falhou', from, error: (err as Error).message }
    }
  }

  /** Baixa, extrai, testa e só então ativa. Separado para poder testar com um arquivo local. */
  async installFromTarball(url: string, tag: string, from?: string): Promise<UpdateResult> {
    mkdirSync(this.root, { recursive: true })
    const tmp = join(this.root, `tmp-${Date.now()}`)
    mkdirSync(tmp, { recursive: true })
    try {
      const res = await this.fetchFn(url, { headers: { 'User-Agent': this.deps.userAgent ?? 'poe2-app' } })
      if (!res.ok || !res.body) throw new Error(`download falhou (HTTP ${res.status})`)
      // O tarball do GitHub tem uma pasta raiz "<dono>-<repo>-<commit>/"; tiramos ela e pegamos só o que o motor usa.
      const file = join(this.root, `download-${Date.now()}.tar.gz`)
      await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(file))
      try {
        await untar({ file, cwd: tmp, strip: 1, filter: (p: string) => /^[^/]+\/(src\/|runtime\/lua\/|manifest\.xml|LICENSE\.md)/.test(p) && !/\.(png|jpe?g|dds|zst|webp)$/i.test(p) })
      } finally {
        rmSync(file, { force: true })
      }
      const version = readManifestVersion(tmp)
      if (!version) throw new Error('o pacote baixado não tem manifest.xml')
      if (!this.isApproved(version)) throw new Error(`a versão ${version} do PoB não está aprovada nos testes do app`)
      if (from && compareVersions(version, from) <= 0) throw new Error(`o pacote é a versão ${version}, não é mais nova que ${from}`)
      await this.selfTest({ ...this.deps.bundled, pobSrc: join(tmp, 'src') })
      const dir = join(this.root, `pob-${version}`)
      rmSync(dir, { recursive: true, force: true })
      renameSync(tmp, dir)
      const active: ActiveEngine = { version, dir, installedAt: new Date().toISOString() }
      writeFileSync(join(this.root, 'active.json'), JSON.stringify(active, null, 2))
      this.cleanup(dir)
      return { status: 'atualizado', from, to: version }
    } catch (err) {
      rmSync(tmp, { recursive: true, force: true })
      return { status: 'falhou', from, to: tag, error: (err as Error).message }
    }
  }

  /** O motor novo precisa subir, carregar uma build real e comparar um item. */
  async selfTest(paths: EnginePaths): Promise<void> {
    const e = new EngineProcess(paths, 60000)
    try {
      await e.start()
      const s = await e.request('load_xml', { xml: this.deps.selfTestXml })
      if (typeof s.stats.Life !== 'number') throw new Error('autoteste: o motor novo não calculou a vida')
      const eq = await e.request('equipped')
      const any = eq.find((x) => x.raw)
      if (!any?.raw) throw new Error('autoteste: build sem item')
      const r = await e.request('compare', { raw: any.raw })
      if (r.slots.length === 0) throw new Error('autoteste: comparação vazia')
    } finally {
      await e.stop()
    }
  }

  /** Mantém só a versão ativa (e nenhuma pasta temporária velha). */
  private cleanup(keep: string): void {
    for (const d of readdirSync(this.root)) {
      const p = join(this.root, d)
      if (p !== keep && (d.startsWith('pob-') || d.startsWith('tmp-') || d.startsWith('download-'))) rmSync(p, { recursive: true, force: true })
    }
  }
}
