const istanbulDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' })

export function validSubscriptionEndDate(date) {
  if (date === null) return true
  if (typeof date !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(date)) return false
  const parsed = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

export function subscriptionExpired(endDate, now = new Date()) {
  return endDate !== null && endDate < istanbulDate.format(now)
}

export const subscriptionEnded = {
  code: 'SUBSCRIPTION_EXPIRED',
  error: 'Firma üyeliğinizin süresi doldu. Lütfen üyeliğinizi yenileyin.',
}
