export type ListingMedia = { id: string; name: string; mimeType: string; type: 'image' | 'video'; url: string }

export type ListingStatus = 'active' | 'reserved' | 'sold' | 'rented' | 'withdrawn' | 'archived'

export type Listing = {
  id: string
  title: string
  type: 'Satılık' | 'Kiralık' | 'Belirtilmemiş'
  property: string
  city: string
  district: string
  neighborhood: string
  price: number
  rooms: string
  area: number
  netArea?: number
  floor?: string
  buildingAge?: string
  features: string[]
  deed?: string
  loan?: string
  assessed?: string
  poster: string
  posterInitials: string
  groups: string[]
  posts: number
  updated: string
  image: string
  media?: ListingMedia[]
  tone: string
  status?: ListingStatus
  description: string
  history: { date: string; label: string; value: string; group: string; person: string }[]
}

export type Office = { id: string; name: string; initials: string; area: string; listings: Listing[]; groups: string[]; groupCount: number }

export const formatPrice = (price: number, type: Listing['type']) => {
  if (!(price > 0)) return 'Belirtilmemiş'
  const amount = new Intl.NumberFormat('tr-TR').format(price)
  return type === 'Kiralık' ? `₺${amount} / ay` : `₺${amount}`
}
