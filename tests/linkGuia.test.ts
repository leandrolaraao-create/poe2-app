import { describe, expect, it } from 'vitest'
import { lerLink } from '../src/shared/linkGuia'

describe('lerLink', () => {
  it('código do PoB não é link', () => expect(lerLink('eNrtfWl...')).toBeUndefined())
  it('Mobalytics', () => expect(lerLink(' https://mobalytics.gg/poe-2/builds/acidic-concoction-pathfinder ')).toEqual({ site: 'Mobalytics', tipo: 'mobalytics' }))
  it('pobb.in', () => expect(lerLink('https://pobb.in/abc123')?.tipo).toBe('pob'))
  it('outro site', () => expect(lerLink('https://exemplo.com/x')).toEqual({ site: 'exemplo.com', tipo: 'outro' }))
})
