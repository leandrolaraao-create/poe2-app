import { describe, expect, it } from 'vitest'
import { charactersUrl, getJson, normalizeAccount, parseCharacterList, toPobCharacter } from '../src/main/ggg/publicProfile'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const res = (status: number, body: string, headers: Record<string, string> = {}) => async () =>
  ({ status, headers: { get: (n: string) => headers[n] ?? null }, text: async () => body })

describe('perfil público da GGG', () => {
  it('confere a conta com #número e monta o endereço', () => {
    expect(normalizeAccount(' Nome#1450 ')).toBe('Nome#1450')
    expect(normalizeAccount('Nome')).toBeUndefined()
    expect(charactersUrl('Nome#1450')).toContain('accountName=Nome%231450&realm=poe2')
  })
  it('lê a lista de personagens', () => {
    expect(parseCharacterList([{ name: 'A', class: 'Titan', level: 59, league: 'Standard' }, { x: 1 }])).toEqual([{ name: 'A', class: 'Titan', level: 59, league: 'Standard' }])
    expect(() => parseCharacterList({ foo: 1 })).toThrow(/formato desconhecido/)
  })
  it('explica perfil privado, espera e resposta que não é JSON', async () => {
    await expect(getJson(res(403, ''), 'u', 'ua')).rejects.toThrow(/Ocultar aba de Personagens/)
    await expect(getJson(res(429, '', { 'Retry-After': '60' }), 'u', 'ua')).rejects.toThrow(/esperar 60 s/)
    await expect(getJson(res(200, '<html>'), 'u', 'ua')).rejects.toThrow(/não respondeu em JSON/)
    await expect(getJson(res(200, '{"error":{"message":"Forbidden"}}'), 'u', 'ua')).rejects.toThrow(/Forbidden/)
  })
  it('junta itens e árvore no formato do importador do PoB e lista o que faltou', () => {
    const c = toPobCharacter(
      { character: { name: 'A', class: 'Witch', level: 10 }, items: [{ inventoryId: 'Helm', baseType: 'Rusted Greathelm' }] },
      { hashes: [1, 2], jewel_data: {} }
    )
    const j = JSON.parse(c.json)
    expect(j.class).toBe('Witch')
    expect(j.equipment).toHaveLength(1)
    expect(j.passives.hashes).toEqual([1, 2])
    expect(c.missing).toEqual(['skills', 'bônus de missões (resistências, espírito etc.)', 'escolha dos nós de atributo (Força/Destreza/Inteligência)'])
  })
})

describe.skipIf(!hasTestEngine())('perfil público no motor real', () => {
  it('o PoB aceita o JSON convertido (classe, nível e item)', async () => {
    const engine = new EngineProcess(testEnginePaths())
    await engine.start()
    try {
      const c = toPobCharacter(
        { character: { name: 'A', class: 'Witch', level: 12 }, items: [{ inventoryId: 'Helm', frameType: 0, name: '', typeLine: 'Rusted Greathelm', baseType: 'Rusted Greathelm', ilvl: 10, identified: true, properties: [], explicitMods: ['+20 to maximum Life'], w: 2, h: 2, x: 0, y: 0 }] },
        { hashes: [], jewel_data: {} }
      )
      const s = await engine.request('load_character_json', { json: c.json })
      expect(s.className).toBe('Witch')
      expect(s.level).toBe(12)
      expect(s.equippedItems).toBe(1)
    } finally { await engine.stop() }
  }, 60000)
})
