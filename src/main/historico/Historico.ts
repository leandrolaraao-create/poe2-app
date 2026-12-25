// Fase 8: banco local do histórico (SQLite, na pasta de dados do app; nada sai do PC). O SQLite é o que já vem dentro do
// Electron (node:sqlite), sem módulo nativo a mais no instalador.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { EngineProcess } from '../engine/EngineProcess'
import type { BuildSummary } from '@shared/engine'
import type { BuildSource } from '@shared/ipc'
import { classeTxt } from '@shared/personagem'
import { assinatura, conteudoDe, hashPersonagem, medidaDe, type FotoConteudo, type FotoContexto, type FotoMedida, type FotoPersonagem, type FotoResumo, type FotoTipo } from '@shared/historico'

export const sha1 = (s: string): string => createHash('sha1').update(s).digest('hex')
const VERSAO = 1

export interface FotoNova { personagem: string; tipo: FotoTipo; origem: string; summary: BuildSummary; medida: FotoMedida; conteudo: FotoConteudo; xml: string }
export type Chapa = Pick<FotoNova, 'summary' | 'medida' | 'conteudo'> & { xmlAgora: string }

/** só as peças da build (itens, joias, gemas, árvore), sem os números */
export async function lerConteudo(e: EngineProcess): Promise<FotoConteudo> {
  const [equip, gemas, arvore, x] = await Promise.all([e.request('equipped', {}), e.request('gem_groups', {}), e.request('tree_state', {}), e.request('export_xml', {})])
  return conteudoDe(equip, gemas, arvore, x.xml)
}

/** Lê do motor tudo o que a foto guarda. Os pedidos vão juntos: o motor responde em fila, então nada muda no meio. */
export async function fotografar(e: EngineProcess, ctx: Omit<FotoContexto, 'alvo' | 'penalidade'>): Promise<Chapa> {
  const [summary, skills, equip, gemas, arvore, x] = await Promise.all([
    e.request('summary', {}), e.request('skills'), e.request('equipped', {}), e.request('gem_groups', {}), e.request('tree_state', {}), e.request('export_xml', {})
  ])
  const contexto: FotoContexto = { ...ctx, alvo: summary.alvo?.tipo, penalidade: summary.resistPenalty }
  return { summary, medida: medidaDe(summary, skills, contexto), conteudo: conteudoDe(equip, gemas, arvore, x.xml), xmlAgora: x.xml }
}

/**
 * De que personagem é a build. O PoB guarda o sha1 do nome do personagem importado; pela API o app faz a mesma conta,
 * então os dois caminhos caem no mesmo histórico. Sem isso: o arquivo, e por último a classe.
 */
export function personagemDe(source: BuildSource, xml: string, s: BuildSummary): FotoPersonagem {
  const quem = classeTxt(s) || 'classe sem dado'
  const arq = (f: string): string => (f.split(/[\\/]/).pop() ?? f).replace(/\.(xml|build)$/i, '')
  if (source.kind === 'api-ggg') return { chave: sha1(source.characterName), nome: source.characterName }
  if (source.kind === 'arquivo-build') return { chave: `guia:${source.file}`, nome: `guia ${arq(source.file)}` }
  const h = hashPersonagem(xml)
  if (source.kind === 'arquivo-pob') return { chave: h ?? `arquivo:${source.file}`, nome: arq(source.file) }
  if (h) return { chave: h, nome: `${quem} (código do PoB)` }
  return source.kind === 'montada' ? { chave: `montada:${s.className ?? ''}`, nome: `${quem} montada no app` } : { chave: `classe:${s.className ?? ''}`, nome: `${quem} (código sem personagem)` }
}

interface Linha {
  id: number; personagem: string; tipo: FotoTipo; criada: string; vista: string; origem: string; classe: string | null; ascensao: string | null
  nivel: number | null; nota: string; medida: string; remedida: number
}

export class Historico {
  private db: DatabaseSync
  /** o que a pessoa precisa saber sobre o arquivo (ex.: estava estragado e foi posto de lado) */
  aviso?: string

  constructor(file: string) {
    mkdirSync(dirname(file), { recursive: true })
    try { this.db = Historico.abrir(file) } catch (err) {
      // versão mais nova do app gravou este arquivo: não mexe nele
      if (!existsSync(file) || !/not a database|malformed/i.test((err as Error).message)) throw err
      const guardado = `${file}.estragado-${Date.now()}`
      renameSync(file, guardado)
      for (const x of ['-wal', '-shm']) if (existsSync(file + x)) renameSync(file + x, guardado + x)
      this.aviso = `O arquivo do histórico estava estragado. Ele foi guardado em ${guardado} e o app começou um novo.`
      this.db = Historico.abrir(file)
    }
  }

  private static abrir(file: string): DatabaseSync {
    const db = new DatabaseSync(file)
    try {
      const v = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
      if (v > VERSAO) throw new Error('o histórico foi gravado por uma versão mais nova do app')
      db.exec(`PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS personagens (chave TEXT PRIMARY KEY, nome TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS fotos (
          id INTEGER PRIMARY KEY AUTOINCREMENT, personagem TEXT NOT NULL REFERENCES personagens(chave), tipo TEXT NOT NULL,
          criada TEXT NOT NULL, vista TEXT NOT NULL, origem TEXT NOT NULL, classe TEXT, ascensao TEXT, nivel INTEGER,
          nota TEXT NOT NULL DEFAULT '', assinatura TEXT NOT NULL,
          medida_importacao TEXT NOT NULL, medida_nova TEXT, conteudo TEXT NOT NULL, xml BLOB NOT NULL);
        CREATE INDEX IF NOT EXISTS fotos_personagem ON fotos(personagem, id);
        PRAGMA user_version = ${VERSAO};`)
      return db
    } catch (err) { db.close(); throw err }
  }

  /** Guarda a foto. Conteúdo igual ao da última do mesmo personagem: só marca que foi vista de novo. */
  guardar(f: FotoNova, nome: string, agora = new Date().toISOString()): { id: number; nova: boolean } {
    const as = sha1(assinatura(f.summary, f.conteudo))
    this.db.prepare('INSERT INTO personagens (chave, nome) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET nome = excluded.nome').run(f.personagem, nome)
    if (f.tipo === 'importacao') {
      const u = this.db.prepare("SELECT id, assinatura FROM fotos WHERE personagem = ? AND tipo <> 'alvo' ORDER BY id DESC LIMIT 1").get(f.personagem) as { id: number; assinatura: string } | undefined
      if (u && u.assinatura === as) {
        this.db.prepare('UPDATE fotos SET vista = ? WHERE id = ?').run(agora, u.id)
        return { id: u.id, nova: false }
      }
    }
    const s = f.summary
    const r = this.db.prepare('INSERT INTO fotos (personagem, tipo, criada, vista, origem, classe, ascensao, nivel, assinatura, medida_importacao, conteudo, xml) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(f.personagem, f.tipo, agora, agora, f.origem, s.className ?? null, s.ascendancy ?? null, s.level ?? null, as, JSON.stringify(f.medida), JSON.stringify(f.conteudo), gzipSync(f.xml))
    return { id: Number(r.lastInsertRowid), nova: true }
  }

  lista(): { personagens: FotoPersonagem[]; fotos: FotoResumo[] } {
    const fotos = (this.db.prepare(`SELECT id, personagem, tipo, criada, vista, origem, classe, ascensao, nivel, nota,
      COALESCE(medida_nova, medida_importacao) AS medida, medida_nova IS NOT NULL AS remedida FROM fotos ORDER BY id`).all() as unknown as Linha[])
      .map((l): FotoResumo => ({ ...l, classe: l.classe ?? undefined, ascensao: l.ascensao ?? undefined, nivel: l.nivel ?? undefined, medida: JSON.parse(l.medida) as FotoMedida, remedida: !!l.remedida }))
    const personagens = (this.db.prepare('SELECT p.chave, p.nome FROM personagens p JOIN fotos f ON f.personagem = p.chave GROUP BY p.chave ORDER BY MAX(f.vista) DESC').all() as unknown as FotoPersonagem[]).map((p) => ({ ...p }))
    return { personagens, fotos }
  }

  conteudo(id: number): FotoConteudo {
    const r = this.db.prepare('SELECT conteudo FROM fotos WHERE id = ?').get(id) as { conteudo: string } | undefined
    if (!r) throw new Error('esta foto não está mais no histórico')
    return JSON.parse(r.conteudo) as FotoConteudo
  }

  /** a última foto (sem os alvos) cujos números do dia foram medidos com outra versão do PoB */
  ultimaDeOutroPob(personagem: string, pob: string): { id: number; criada: string; medida: FotoMedida } | undefined {
    const l = this.db.prepare("SELECT id, criada, medida_importacao AS medida FROM fotos WHERE personagem = ? AND tipo <> 'alvo' ORDER BY id DESC").all(personagem) as { id: number; criada: string; medida: string }[]
    for (const x of l) { const medida = JSON.parse(x.medida) as FotoMedida; if (medida.contexto.pob && medida.contexto.pob !== pob) return { id: x.id, criada: x.criada, medida } }
    return undefined
  }

  xml(id: number): string {
    const r = this.db.prepare('SELECT xml FROM fotos WHERE id = ?').get(id) as { xml: Uint8Array } | undefined
    if (!r) throw new Error('esta foto não está mais no histórico')
    return gunzipSync(r.xml).toString('utf8')
  }

  /** números medidos de novo; os da importação continuam guardados */
  remedir(id: number, m: FotoMedida): void { this.db.prepare('UPDATE fotos SET medida_nova = ? WHERE id = ?').run(JSON.stringify(m), id) }
  voltarMedidas(personagem: string): void { this.db.prepare('UPDATE fotos SET medida_nova = NULL WHERE personagem = ?').run(personagem) }
  anotar(id: number, nota: string): void { this.db.prepare('UPDATE fotos SET nota = ? WHERE id = ?').run(nota.trim().slice(0, 200), id) }
  apagar(id: number): void { this.db.prepare('DELETE FROM fotos WHERE id = ?').run(id) }
  fechar(): void { this.db.close() }
}
