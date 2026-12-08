import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodePobCode, encodePobCode, PobCodeError } from '../src/main/build/pobCode'

const xml = readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8')

describe('código do PoB', () => {
  it('ida e volta devolve o mesmo XML', () => {
    expect(decodePobCode(encodePobCode(xml))).toBe(xml)
  })
  it('aceita espaços e quebras de linha no código colado', () => {
    const code = encodePobCode(xml).replace(/(.{60})/g, '$1\n  ')
    expect(decodePobCode(code)).toBe(xml)
  })
  it('aceita o XML colado direto', () => {
    expect(decodePobCode(xml)).toBe(xml.trim())
  })
  it('recusa link', () => {
    expect(() => decodePobCode('https://pobb.in/abc')).toThrow(/link/)
  })
  it('recusa lixo', () => {
    expect(() => decodePobCode('olá mundo!')).toThrow(PobCodeError)
    expect(() => decodePobCode('AAAA')).toThrow(PobCodeError)
  })
  it('recusa build do PoE1', () => {
    const poe1 = encodePobCode('<?xml version="1.0"?><PathOfBuilding><Build/></PathOfBuilding>')
    expect(() => decodePobCode(poe1)).toThrow(/PoE1/)
  })
})
