const dateFormatter = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'UTC' })

export function formatSubscriptionDate(date: string) {
  return dateFormatter.format(new Date(`${date}T00:00:00Z`))
}
