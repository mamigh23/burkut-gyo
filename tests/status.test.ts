import { describe, expect, it } from 'vitest'
import { mapStatusScopeToParam, matchesStatusScope } from '../src/parse'

describe('matchesStatusScope', () => {
  it('canlı kapsam aktif, rezerve ve kiralanan ilanları içerir', () => {
    expect(matchesStatusScope('active', 'live')).toBe(true)
    expect(matchesStatusScope('reserved', 'live')).toBe(true)
    expect(matchesStatusScope('rented', 'live')).toBe(true)
  })

  it('canlı kapsam satılan, arşiv ve çekilen ilanları dışlar', () => {
    expect(matchesStatusScope('sold', 'live')).toBe(false)
    expect(matchesStatusScope('archived', 'live')).toBe(false)
    expect(matchesStatusScope('withdrawn', 'live')).toBe(false)
  })

  it('durum alanı yoksa aktif sayılır', () => {
    expect(matchesStatusScope(undefined, 'live')).toBe(true)
    expect(matchesStatusScope(undefined, 'sold')).toBe(false)
  })

  it('satılan kapsamı yalnızca satılanları getirir', () => {
    expect(matchesStatusScope('sold', 'sold')).toBe(true)
    expect(matchesStatusScope('reserved', 'sold')).toBe(false)
  })

  it('arşiv kapsamı arşiv ve çekileni birleştirir', () => {
    expect(matchesStatusScope('archived', 'archived')).toBe(true)
    expect(matchesStatusScope('withdrawn', 'archived')).toBe(true)
    expect(matchesStatusScope('rented', 'archived')).toBe(false)
  })

  it('tümü kapsamı her durumu geçirir', () => {
    for (const status of ['active', 'reserved', 'sold', 'rented', 'withdrawn', 'archived'] as const) {
      expect(matchesStatusScope(status, 'all')).toBe(true)
    }
  })
})

describe('mapStatusScopeToParam', () => {
  it('canlı kapsamı üç duruma çevirir', () => expect(mapStatusScopeToParam('live')).toBe('active,reserved,rented'))
  it('satılan kapsamı tek duruma çevirir', () => expect(mapStatusScopeToParam('sold')).toBe('sold'))
  it('arşiv kapsamı iki duruma çevirir', () => expect(mapStatusScopeToParam('archived')).toBe('archived,withdrawn'))
  it('tümü için parametre döndürmez', () => expect(mapStatusScopeToParam('all')).toBeUndefined())
})
