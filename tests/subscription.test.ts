import { describe, expect, it } from 'vitest'
import { subscriptionExpired, validSubscriptionEndDate } from '../server/subscription.mjs'

describe('firma üyeliğinin bitiş tarihi', () => {
  it('Türkiye saatine göre son günün tamamında erişime izin verir', () => {
    expect(subscriptionExpired('2027-01-15', new Date('2027-01-15T20:59:59.999Z'))).toBe(false)
    expect(subscriptionExpired('2027-01-15', new Date('2027-01-15T21:00:00Z'))).toBe(true)
  })

  it('süresiz üyelik sona ermez', () => {
    expect(subscriptionExpired(null, new Date('2099-12-31T23:59:59Z'))).toBe(false)
  })

  it('takvimde olmayan tarihleri ve yanlış biçimi reddeder', () => {
    expect(validSubscriptionEndDate('2028-02-29')).toBe(true)
    expect(validSubscriptionEndDate('2027-02-29')).toBe(false)
    expect(validSubscriptionEndDate('2027-2-19')).toBe(false)
    expect(validSubscriptionEndDate('2027-04-31')).toBe(false)
  })
})
