export type ListingMedia = { id: string; name: string; mimeType: string; type: 'image' | 'video'; url: string }

export type ListingStatus = 'active' | 'reserved' | 'sold' | 'rented' | 'withdrawn' | 'archived'

export type Listing = {
  id: string
  title: string
  type: 'Satılık' | 'Kiralık'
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

const photo = {
  villa: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=85',
  apartment: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=85',
  living: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=85',
  building: 'https://images.unsplash.com/photo-1460317442991-0ec209397118?auto=format&fit=crop&w=1200&q=85',
  coast: 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1200&q=85',
  modern: 'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1200&q=85',
}

const sharedHistory = [
  { date: '22 Eki, 20:18', label: 'Yeni paylaşım · fiyat değişti', value: '₺7.250.000', group: 'Büyükçekmece Portföy', person: 'Mert A.' },
  { date: '21 Eki, 16:42', label: 'İlan ilk kez bulundu', value: '₺7.500.000', group: 'İstanbul Avrupa Yakası', person: 'Selin K.' },
]

const buyukcekmece: Listing[] = [
  {
    id: 'BK-1048', title: 'Deniz manzaralı, müstakil villa', type: 'Satılık', property: 'Villa', city: 'İstanbul', district: 'Büyükçekmece', neighborhood: 'Güzelce', price: 7250000, rooms: '4+2', area: 280, netArea: 245, floor: '2 katlı', buildingAge: '8 yaşında', features: ['Deniz manzarası', 'Bahçeli', 'Kapalı otopark', 'Şömine'], deed: 'Kat mülkiyetli', loan: 'Krediye uygun', assessed: '₺6.900.000', poster: 'Mert A.', posterInitials: 'MA', groups: ['Büyükçekmece Portföy', 'İstanbul Avrupa Yakası', 'Villa & Müstakil Yaşam'], posts: 3, updated: '8 dk önce', image: photo.villa, tone: 'sand', description: 'Güzelce’de site içerisinde, deniz manzaralı ve bakımlı müstakil villa. Geniş bahçesi ve açık terasıyla aile yaşamına uygun.', history: sharedHistory,
  },
  {
    id: 'BK-1052', title: 'Aydınlık 2+1, metroya yakın', type: 'Satılık', property: 'Daire', city: 'İstanbul', district: 'Kağıthane', neighborhood: 'Çağlayan', price: 4850000, rooms: '2+1', area: 105, netArea: 92, floor: '5. kat', buildingAge: '4 yaşında', features: ['Metroya 4 dk', 'Ebeveyn banyosu', 'Kapalı otopark'], deed: 'Kat mülkiyetli', loan: 'Krediye uygun', assessed: 'Belirtilmemiş', poster: 'Ece Y.', posterInitials: 'EY', groups: ['İstanbul Avrupa Yakası', 'Kağıthane Gayrimenkul'], posts: 2, updated: '24 dk önce', image: photo.living, tone: 'blue', description: 'Çağlayan’da ulaşım noktalarına yakın, gün boyu güneş alan ferah daire. Taşınmaya hazır durumda.', history: [{ date: '22 Eki, 19:52', label: 'Yeni paylaşım', value: '₺4.850.000', group: 'Kağıthane Gayrimenkul', person: 'Ece Y.' }, { date: '20 Eki, 11:16', label: 'İlan ilk kez bulundu', value: '₺4.850.000', group: 'İstanbul Avrupa Yakası', person: 'Burak T.' }],
  },
  {
    id: 'BK-1057', title: 'Sahile yakın, yenilenmiş 3+1', type: 'Satılık', property: 'Daire', city: 'İstanbul', district: 'Bakırköy', neighborhood: 'Ataköy 7-8-9-10. Kısım', price: 11900000, rooms: '3+1', area: 165, netArea: 148, floor: '8. kat', buildingAge: '12 yaşında', features: ['Deniz manzarası', 'Kapalı havuz', 'Güvenlik'], deed: 'Kat mülkiyetli', loan: 'Krediye uygun', assessed: '₺10.700.000', poster: 'Okan D.', posterInitials: 'OD', groups: ['Avrupa Yakası Fırsatlar', 'Bakırköy Emlak Ağı'], posts: 1, updated: '1 sa önce', image: photo.coast, tone: 'mint', description: 'Ataköy’de sahile ve sosyal alanlara yürüme mesafesinde, yenilenmiş daire.', history: [{ date: '22 Eki, 19:10', label: 'İlan ilk kez bulundu', value: '₺11.900.000', group: 'Bakırköy Emlak Ağı', person: 'Okan D.' }],
  },
  {
    id: 'BK-1061', title: 'Geniş teraslı, yeni bina 1+1', type: 'Kiralık', property: 'Daire', city: 'İstanbul', district: 'Beşiktaş', neighborhood: 'Dikilitaş', price: 32500, rooms: '1+1', area: 72, netArea: 64, floor: '3. kat', buildingAge: '1 yaşında', features: ['Geniş teras', 'Eşyalı', 'Metroya yakın'], deed: 'Belirtilmemiş', loan: 'Belirtilmemiş', assessed: 'Belirtilmemiş', poster: 'Sude N.', posterInitials: 'SN', groups: ['Beşiktaş Emlak Paylaşım'], posts: 1, updated: '2 sa önce', image: photo.modern, tone: 'peach', description: 'Dikilitaş’ta yeni binada, geniş teraslı ve eşyalı kiralık daire.', history: [{ date: '22 Eki, 17:42', label: 'İlan ilk kez bulundu', value: '₺32.500 / ay', group: 'Beşiktaş Emlak Paylaşım', person: 'Sude N.' }],
  },
  {
    id: 'BK-1064', title: 'Bahçeli, aile yaşamına uygun 3+1', type: 'Satılık', property: 'Daire', city: 'İstanbul', district: 'Esenyurt', neighborhood: 'Yeşilkent', price: 3980000, rooms: '3+1', area: 145, netArea: 128, floor: 'Bahçe katı', buildingAge: '6 yaşında', features: ['Özel bahçe', 'Site içinde', 'Çocuk parkı'], deed: 'Kat irtifaklı', loan: 'Krediye uygun', assessed: 'Belirtilmemiş', poster: 'Deniz K.', posterInitials: 'DK', groups: ['Esenyurt & Beylikdüzü', 'İstanbul Avrupa Yakası'], posts: 2, updated: '3 sa önce', image: photo.apartment, tone: 'peach', description: 'Yeşilkent’te site içinde, bahçe kullanım alanı bulunan geniş daire.', history: [{ date: '22 Eki, 16:55', label: 'Yeni paylaşım', value: '₺3.980.000', group: 'Esenyurt & Beylikdüzü', person: 'Deniz K.' }, { date: '21 Eki, 09:21', label: 'İlan ilk kez bulundu', value: '₺3.980.000', group: 'İstanbul Avrupa Yakası', person: 'Ayşe B.' }],
  },
  {
    id: 'BK-1070', title: 'Yeni projede ferah 2+1', type: 'Satılık', property: 'Daire', city: 'İstanbul', district: 'Başakşehir', neighborhood: 'Kayabaşı', price: 6325000, rooms: '2+1', area: 120, floor: '6. kat', buildingAge: 'Sıfır', features: ['Site içinde', 'Kapalı havuz', 'Güvenlik'], deed: 'Kat irtifaklı', loan: 'Belirtilmemiş', assessed: 'Belirtilmemiş', poster: 'Ali R.', posterInitials: 'AR', groups: ['Yeni Proje & Lansmanlar'], posts: 1, updated: '4 sa önce', image: photo.building, tone: 'blue', description: 'Kayabaşı’nda yeni projede, sosyal olanakları ve peyzaj alanı bulunan 2+1 daire.', history: [{ date: '22 Eki, 15:33', label: 'İlan ilk kez bulundu', value: '₺6.325.000', group: 'Yeni Proje & Lansmanlar', person: 'Ali R.' }],
  },
]

const kadikoy: Listing[] = [
  { ...buyukcekmece[0], id: 'BK-2041', title: 'Moda’da bahçe kullanımlı tarihi daire', district: 'Kadıköy', neighborhood: 'Moda', price: 9850000, rooms: '3+1', area: 155, netArea: 138, floor: 'Bahçe katı', features: ['Bahçe kullanımı', 'Yüksek tavan', 'Yenilenmiş'], poster: 'Derya S.', posterInitials: 'DS', groups: ['Kadıköy Portföy Ağı', 'Anadolu Yakası Emlak'], posts: 2, updated: '12 dk önce', image: photo.living, description: 'Moda’nın sakin sokaklarında, yüksek tavanlı ve kendine ait bahçe kullanımlı daire.', history: sharedHistory.map((x) => ({ ...x, value: '₺9.850.000' })) },
  { ...buyukcekmece[1], id: 'BK-2044', title: 'Fenerbahçe’de deniz manzaralı 2+1', district: 'Kadıköy', neighborhood: 'Fenerbahçe', price: 14200000, rooms: '2+1', area: 132, netArea: 118, floor: '10. kat', features: ['Deniz manzarası', 'Kapalı otopark', 'Güvenlik'], poster: 'Onur Ç.', posterInitials: 'OÇ', groups: ['Anadolu Yakası Emlak'], posts: 1, updated: '45 dk önce', image: photo.coast, history: sharedHistory.slice(1) },
  { ...buyukcekmece[2], id: 'BK-2047', title: 'Acıbadem’de site içinde 3+1', district: 'Üsküdar', neighborhood: 'Acıbadem', price: 9250000, rooms: '3+1', area: 148, poster: 'Pelin A.', posterInitials: 'PA', groups: ['Üsküdar Gayrimenkul'], posts: 1, updated: '2 sa önce', image: photo.apartment, history: sharedHistory.slice(1) },
  { ...buyukcekmece[3], id: 'BK-2050', title: 'Caddebostan’da eşyalı 1+1', district: 'Kadıköy', neighborhood: 'Caddebostan', price: 42500, poster: 'İlayda M.', posterInitials: 'İM', groups: ['Kadıköy Portföy Ağı'], posts: 1, updated: '3 sa önce', image: photo.modern, history: sharedHistory.slice(1) },
]

const ankara: Listing[] = [
  { ...buyukcekmece[0], id: 'BK-3041', title: 'Çayyolu’nda müstakil bahçeli villa', city: 'Ankara', district: 'Çankaya', neighborhood: 'Alacaatlı', price: 16800000, rooms: '5+2', area: 340, poster: 'Emre G.', posterInitials: 'EG', groups: ['Ankara Villa Portföyü', 'Çankaya Gayrimenkul'], posts: 2, updated: '19 dk önce', image: photo.villa, history: sharedHistory },
  { ...buyukcekmece[1], id: 'BK-3045', title: 'Çukurambar’da geniş 3+1', city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar', price: 7650000, rooms: '3+1', area: 155, poster: 'Buse H.', posterInitials: 'BH', groups: ['Ankara Merkez Emlak'], posts: 1, updated: '1 sa önce', image: photo.living, history: sharedHistory.slice(1) },
  { ...buyukcekmece[2], id: 'BK-3052', title: 'Yaşamkent’te site içi 2+1', city: 'Ankara', district: 'Çankaya', neighborhood: 'Yaşamkent', price: 5380000, rooms: '2+1', area: 118, poster: 'Cem T.', posterInitials: 'CT', groups: ['Ankara Merkez Emlak'], posts: 1, updated: '2 sa önce', image: photo.building, history: sharedHistory.slice(1) },
]

const istanbulGroups = [
  'Büyükçekmece Portföy', 'İstanbul Avrupa Yakası', 'Villa & Müstakil Yaşam', 'Kağıthane Gayrimenkul',
  'Avrupa Yakası Fırsatlar', 'Bakırköy Emlak Ağı', 'Beşiktaş Emlak Paylaşım', 'Esenyurt & Beylikdüzü',
  'Yeni Proje & Lansmanlar', 'İstanbul Satılık Daireler', 'Büyükçekmece Emlakçıları', 'Beylikdüzü Portföy Grubu',
  'Avcılar Satılık & Kiralık', 'Başakşehir Yeni Projeler', 'Bahçeşehir Gayrimenkul Ağı', 'Florya & Yeşilköy Emlak',
  'Şişli Gayrimenkul Paylaşım', 'Sarıyer Lüks Portföy', 'Zekeriyaköy Villaları', 'Emlak Danışmanları İstanbul',
  'İstanbul Güncel İlanlar', 'Yatırımlık Gayrimenkuller', 'Konut Portföy Havuzu', 'İstanbul Ticari Portföy',
  'Bakırköy & Ataköy Emlak', 'Küçükçekmece İlan Ağı', 'Esenyurt Fırsat İlanları', 'Göktürk Portföy Paylaşımı',
  'Beylikdüzü 1+1 / 2+1', 'Göl Manzaralı Villalar', 'Yeni Bina İlanları İstanbul', 'İstanbul Emlak Çevresi',
  'Müteahhit & Proje İlanları', 'Uygun Fiyatlı Daireler', 'İstanbul Kiralık Evler', 'Avrupa Yakası Villa Ağı',
  'Acil Satılık Portföyler', 'İstanbul Ticari Emlak', 'Satılık Arsa & Projeler', 'Büyükçekmece Sahil Hattı',
  'İstanbul Premium Portföy', 'Emlak Paylaşım Merkezi',
]
const anadoluGroups = [
  'Kadıköy Portföy Ağı', 'Anadolu Yakası Emlak', 'Üsküdar Gayrimenkul', 'Ataşehir İlan Havuzu',
  'Kartal & Maltepe Emlak', 'Kadıköy Satılık Daireler', 'Fenerbahçe Lüks Portföy', 'Pendik Yatırımlık Daireler',
  'Çekmeköy Villa Ağı', 'Bostancı Emlak Paylaşım', 'Acıbadem Portföy Grubu', 'Anadolu Yakası Kiralıklar',
  'Tuzla Yeni Projeler', 'Ümraniye Gayrimenkul', 'Sancaktepe Konut Portföyü', 'İstanbul Anadolu Güncel İlanlar',
  'Suadiye & Caddebostan', 'Beykoz Villa Portföyü', 'Emlak Danışmanları Anadolu', 'Maltepe Sahil İlanları',
  'Ataşehir Finans Merkezi', 'Kadıköy Kiralık Evler', 'Anadolu Yakası Fırsatlar', 'Şile Arsa & Villa',
  'Yatırımlık Konut Ağı', 'Yeni Bina Anadolu Yakası', 'Konut Portföy Paylaşımı', 'İstanbul Emlak Çevresi',
]
const ankaraGroups = [
  'Ankara Villa Portföyü', 'Çankaya Gayrimenkul', 'Ankara Merkez Emlak', 'Çayyolu Satılık Evler',
  'Ümitköy & Yaşamkent', 'Ankara Yeni Projeler', 'Batıkent Portföy Ağı', 'Gölbaşı Villa & Arsa',
  'Ankara Kiralık Daireler', 'Emlak Danışmanları Ankara', 'Çukurambar Konut Ağı', 'Ankara Güncel İlanlar',
  'Yatırımlık Ankara Portföyü', 'Etimesgut Satılık Daireler', 'İncek Lüks Konutlar', 'Ankara Ticari Emlak',
  'Keçiören Portföy Paylaşımı', 'Ankara Emlak Çevresi', 'Bağlıca Yeni Konutlar',
]

export const offices: Office[] = [
  { id: 'istanbul', name: 'Bürküt GYO · İstanbul', initials: 'İS', area: 'İstanbul', listings: buyukcekmece, groups: istanbulGroups, groupCount: istanbulGroups.length },
  { id: 'anadolu', name: 'Marmara Portföy', initials: 'MP', area: 'İstanbul Anadolu', listings: kadikoy, groups: anadoluGroups, groupCount: anadoluGroups.length },
  { id: 'ankara', name: 'Ankara Merkez Emlak', initials: 'AM', area: 'Ankara', listings: ankara, groups: ankaraGroups, groupCount: ankaraGroups.length },
]

export const formatPrice = (price: number, type: Listing['type']) => {
  const amount = new Intl.NumberFormat('tr-TR').format(price)
  return type === 'Kiralık' ? `₺${amount} / ay` : `₺${amount}`
}

export const groupNames = istanbulGroups
