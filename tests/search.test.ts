import { describe, expect, it } from 'vitest'
import { validateSavedSearchCriteria } from '../src/search'

const base = {
  name: 'Kağıthane 2+1', query: '', type: 'Tümü', propertyType: 'Tümü',
  district: 'Kağıthane', neighborhood: 'Tümü', room: '2+1', floor: 'Tümü', deed: 'Tümü',
  priceMin: '', priceMax: '5.000.000', areaMin: '', areaMax: '', loanOnly: true, selectedGroup: '',
}

describe('validateSavedSearchCriteria', () => {
  it('geçerli gövdeyi kırpıp geçirir', () => {
    const result = validateSavedSearchCriteria({ ...base, name: '  Kağıthane 2+1  ' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.name).toBe('Kağıthane 2+1')
      expect(result.value.district).toBe('Kağıthane')
      expect(result.value.loanOnly).toBe(true)
    }
  })

  it('boş adı reddeder', () => {
    expect(validateSavedSearchCriteria({ ...base, name: '   ' })).toEqual({ ok: false, error: 'Arama adı 1–60 karakter olmalı.' })
  })

  it('60 karakter üstü adı reddeder', () => {
    expect(validateSavedSearchCriteria({ ...base, name: 'a'.repeat(61) }).ok).toBe(false)
  })

  it('eksik alanlara varsayılan yazar', () => {
    const result = validateSavedSearchCriteria({ name: 'yalın arama' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.type).toBe('Tümü')
      expect(result.value.query).toBe('')
      expect(result.value.priceMax).toBe('')
      expect(result.value.loanOnly).toBe(false)
    }
  })

  it('yanlış tipleri reddeder', () => {
    expect(validateSavedSearchCriteria({ ...base, loanOnly: 'evet' }).ok).toBe(false)
    expect(validateSavedSearchCriteria({ ...base, district: 5 }).ok).toBe(false)
    expect(validateSavedSearchCriteria(null).ok).toBe(false)
  })

  it('uzun metinleri kısaltır', () => {
    const result = validateSavedSearchCriteria({ ...base, district: 'x'.repeat(200) })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.district).toHaveLength(100)
  })
})
