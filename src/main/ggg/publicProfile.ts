// Perfil público do pathofexile.com (aba Personagens visível): o mesmo caminho que o site usa para mostrar
// o personagem de alguém. Não precisa de login nem de cookie (não usa POESESSID).
// ATENÇÃO: estes endereços não estão na documentação da GGG (escolha do Leandro em 08/12/2026, com o código do
// PoB como alternativa). Podem mudar ou ser bloqueados; se mudarem, o app diz o que veio e não inventa nada.
// Uma busca por clique; respeita o "espere N segundos" (429) que a GGG mandar.

export const PROFILE_BASE = 'https://www.pathofexile.com/character-window'
export const REALM = 'poe2'

import type { PublicCharacter } from '@shared/ipc'
export type { PublicCharacter }

/** Conta como aparece no site: nome#1234. */
export function normalizeAccount(raw: string): string | undefined {
  const s = raw.trim()
  return /^[^\s#]{2,}#\d{3,5}$/.test(s) ? s : undefined
}

export function charactersUrl(account: string): string {
  return `${PROFILE_BASE}/get-characters?accountName=${encodeURIComponent(account)}&realm=${REALM}`
}

export function itemsUrl(account: string, character: string): string {
  return `${PROFILE_BASE}/get-items?accountName=${encodeURIComponent(account)}&character=${encodeURIComponent(character)}&realm=${REALM}`
}

export function passivesUrl(account: string, character: string): string {
  return `${PROFILE_BASE}/get-passive-skills?accountName=${encodeURIComponent(account)}&character=${encodeURIComponent(character)}&realm=${REALM}`
}

type Json = Record<string, unknown>
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A GGG às vezes responde 200 com {error:{message}}. */
export function gggError(body: unknown): string | undefined {
  if (isObj(body) && isObj(body.error)) return String(body.error.message ?? 'erro sem mensagem')
  return undefined
}

export function parseCharacterList(body: unknown): PublicCharacter[] {
  const list = Array.isArray(body) ? body : isObj(body) && Array.isArray(body.characters) ? body.characters : undefined
  if (!list) throw new Error('a resposta da GGG não trouxe a lista de personagens (formato desconhecido; veja o registro)')
  return list.filter(isObj).filter((c) => typeof c.name === 'string').map((c) => ({
    name: c.name as string,
    class: typeof c.class === 'string' ? c.class : undefined,
    level: typeof c.level === 'number' ? c.level : undefined,
    league: typeof c.league === 'string' ? c.league : undefined
  }))
}

export interface Converted {
  /** JSON no formato que o importador do PoB espera (o mesmo da API oficial: GET /character/poe2/<nome>) */
  json: string
  /** o que não veio do site e ficou de fora (vira aviso na tela; nada é preenchido por suposição) */
  missing: string[]
}

/**
 * Junta as duas respostas públicas (itens e árvore) no formato do personagem da API oficial, que é o que o
 * importador do PoB lê: class, level, equipment, jewels, skills, passives{hashes, specialisations, jewel_data}.
 * Só copia campos; não calcula nem completa nada.
 */
export function toPobCharacter(items: unknown, passives: unknown): Converted {
  if (!isObj(items)) throw new Error('resposta de itens em formato desconhecido')
  if (!isObj(passives)) throw new Error('resposta da árvore em formato desconhecido')
  const missing: string[] = []
  const ch = isObj(items.character) ? items.character : {}
  const allItems = (Array.isArray(items.items) ? items.items : Array.isArray(items.equipment) ? items.equipment : []).filter(isObj)
  // gemas de skill: o PoE2 pode mandá-las num campo próprio ou como itens de um inventário de skills
  const isSkill = (i: Json) => typeof i.inventoryId === 'string' && /^Skill/i.test(i.inventoryId)
  const skills = (Array.isArray(items.skills) ? items.skills : Array.isArray(passives.skills) ? passives.skills : allItems.filter(isSkill)).filter(isObj)
  const equipment = allItems.filter((i) => !isSkill(i))
  const jewels = (Array.isArray(passives.items) ? passives.items : Array.isArray(items.jewels) ? items.jewels : []).filter(isObj)
  const hashes = Array.isArray(passives.hashes) ? passives.hashes : undefined
  if (typeof ch.class !== 'string') missing.push('classe')
  if (typeof ch.level !== 'number') missing.push('nível')
  if (equipment.length === 0) missing.push('itens equipados')
  if (skills.length === 0) missing.push('skills')
  if (!hashes) missing.push('árvore de passivas')
  if (!Array.isArray(passives.quest_stats)) missing.push('bônus de missões (resistências, espírito etc.)')
  if (hashes && !isObj(passives.skill_overrides)) missing.push('escolha dos nós de atributo (Força/Destreza/Inteligência)')
  const out = {
    name: ch.name,
    class: ch.class,
    level: ch.level,
    league: ch.league,
    equipment,
    jewels,
    skills,
    // a árvore vai inteira como veio; só as tabelas que o importador do PoB percorre ganham {} quando faltam
    passives: {
      ...passives,
      hashes: hashes ?? [],
      specialisations: isObj(passives.specialisations) ? passives.specialisations : {},
      jewel_data: isObj(passives.jewel_data) ? passives.jewel_data : {},
      skill_overrides: isObj(passives.skill_overrides) ? passives.skill_overrides : {},
      quest_stats: Array.isArray(passives.quest_stats) ? passives.quest_stats : []
    }
  }
  return { json: JSON.stringify(out), missing }
}

export interface FetchLike {
  (url: string, init?: { headers?: Record<string, string> }): Promise<{ status: number; headers: { get(n: string): string | null }; text(): Promise<string> }>
}

/** Uma chamada ao site; erros em português, com o motivo que a GGG deu. */
export async function getJson(fetchFn: FetchLike, url: string, userAgent: string): Promise<unknown> {
  const r = await fetchFn(url, { headers: { 'User-Agent': userAgent, Accept: 'application/json' } })
  const text = await r.text()
  if (r.status === 429) {
    const wait = r.headers.get('Retry-After')
    throw new Error(`a GGG pediu para esperar${wait ? ` ${wait} s` : ''} antes de buscar de novo`)
  }
  if (r.status === 403) throw new Error('perfil privado: no pathofexile.com, em Minha Conta > Privacidade, desmarque "Ocultar aba de Personagens" e clique em Atualização')
  if (r.status === 404) throw new Error('conta ou personagem não encontrado (confira o nome com o #número)')
  if (r.status !== 200) throw new Error(`o site da GGG respondeu ${r.status}`)
  let body: unknown
  try { body = JSON.parse(text) } catch { throw new Error('o site da GGG não respondeu em JSON (pode ter mudado ou bloqueado; veja o registro)') }
  const err = gggError(body)
  if (err) throw new Error(`a GGG respondeu: ${err}`)
  return body
}
