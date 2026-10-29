# Bürküt GYO · İlan Portföyü

WhatsApp gruplarında paylaşılan ilanları tek portföyde arama fikrini uygulayan, çok ofisli, çalışan web uygulaması.

## Çalıştırma

Geliştirme (Vite, sıcak yenileme):

```bash
npm install
npm run dev
```

Çalışan uygulama (derlenmiş sürüm, tek süreç):

```bash
npm run serve      # = npm run build && npm start
```

`npm start` derlenmiş `dist/` klasörünü ve `/api` uç noktalarını aynı sunucudan sunar
(varsayılan `http://localhost:4173`). Yerel API, Node.js 24'ün yerleşik SQLite modülünü kullanır.

### Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `4173` | Üretim sunucusunun portu |
| `HOST` | `0.0.0.0` | Dinlenen adres |
| `DATA_DIR` | `./data` | SQLite dosyası ve medyanın kökü. Yedeklemek için bu klasörü kopyalayın. |
| `NODE_ENV` | — | `production` ise çerez `Secure` olur ve demo hesap tohumlanmaz. |
| `BURKUT_DEMO_PASSWORD` | `BurkutDemo2026!` | Geliştirme demo hesabının parolası |

### Yedekleme

Verinin tamamı `DATA_DIR` altındadır: `burkut-dev.sqlite` (+ `-wal`, `-shm`) ve `media/`.
Sunucuyu durdurup bu klasörü kopyalamak tutarlı bir yedek verir.

## Testler

```bash
npm test        # birim testleri (ayrıştırma, eşleştirme, arama)
npm run test:e2e  # derler ve gerçek tarayıcıda uçtan uca testleri çalıştırır
```

Uçtan uca testler `e2e/.data` altında ayrı bir veritabanı kullanır; geliştirme verisine dokunmaz.

## Uygulamada deneyin

- Giriş ekranında örnek hesapla devam edin: `demo@burkut.test` / `BurkutDemo2026!`.
- Arama kutusuna `Kağıthane'de 5 milyon altı, krediye uygun 2+1` yazıp Enter'a basın.
- Fiyat, metrekare, mahalle, kat, tapu ve kredi uygunluğu filtrelerini birlikte kullanın.
- `Kaydedilenler` menüsünden kaydettiğiniz ilanları ayrı listeleyin; seçiminiz tarayıcıda korunur.
- Arama ve filtrelerinizi adlandırıp çalışma alanına göre tarayıcıda saklayın; kaydedilmiş aramayı seçerek ölçütleri geri yükleyin.
- Kartlarda tekrar paylaşım sayısını ve ilan ayrıntılarında kaynak grup / paylaşan / fiyat geçmişini inceleyin.
- İlan ayrıntısında **Düzenle** ile başlık, fiyat, alan, tapu, kredi ve açıklamayı güncelleyin; **Durum** menüsünden aktif / rezerve / satıldı / kiralandı / çekildi / arşivde seçin; **İlanı sil** ile kaydı portföyden kaldırın. Değişiklikler sunucuda saklanır ve ofisin diğer üyelerine de yansır.
- `Mesajdan ilan al` düğmesine basıp WhatsApp'tan seçtiğiniz mesajı yapıştırın. Fiyat, brüt/net m², oda, kat, bazı özellikler, tapu, kredi ve konum metinden ön doldurulur; alanları kontrol edip düzeltin. Fotoğraf/video dosyalarını aynı formdan ekleyebilirsiniz. Aynı tür, emlak türü, ilçe, mahalle ve oda düzeninde, alanı en fazla %15 farklı olan kayıt mevcut ilana eşleşir. Hiç kaynak grubu olmayan yeni bir ofiste grup adını forma elle yazabilirsiniz.
- `Sohbet dışa aktarımı` düğmesinden WhatsApp grubunu `.txt` olarak dışa aktarıp toplu inceleme kuyruğuna alın. Adayları gönderen/tarih/metinde arayın; bekleyen, olası tekrar, eklenen ve atlananları ayrı filtreleyin. Olası tekrar uyarısı bilinen mahalle/ilçe, ilan türü, oda ve alan benzerliğini kullanır; bu bir inceleme ipucudur, otomatik birleştirme kararı değildir.
- Üstteki çalışma alanı menüsünden ofisler arasında geçiş yapın; seçiminiz yenilemede korunur. Aynı menüden yeni ofis oluşturun.
- `Ekip ve erişim` ekranında üyeleri görün, yönetici/danışman davet bağlantısı üretip kopyalayın ve bekleyen davetleri takip edin.
- `Kaynak gruplar` bölümünde grup akışını arayın ve **Tekrar paylaşımı simüle et** düğmesini kullanın.

## Mimari kısa not

- `src/App.tsx` — arayüz, ekranlar ve modallar.
- `src/parse.ts` — saf fonksiyonlar: Türkçe sayı okuma, WhatsApp `.txt` ayrıştırma, olası-tekrar kümeleme, ilan kimliği. Birim testleri burayı kapsar.
- `src/data.ts` — tipler ve `formatPrice`; demo ofis listesi buradan gelir.
- `server/api.mjs` — `/api` uç noktaları (Vite dev plugin'i ve üretim sunucusu aynı işleyiciyi kullanır).
- `server/store.mjs` — SQLite şeması, göçler ve `DATA_DIR` çözümlemesi.
- `server/seed.mjs` + `shared/offices.json` — demo ofis ve ilanlarının tek seferlik tohumlanması.
- `server/prod.mjs` — `dist/` ve API'yi birlikte sunan üretim sunucusu.

## Sınırlar

İlan verileri örnektir ve WhatsApp'a otomatik bağlanılmaz. Toplu inceleme yalnızca WhatsApp'ın metin dışa aktarımını okur; her mesajı danışman tek tek onaylar. Seçilen fotoğraf/video dosyaları en fazla 20 MB/dosya ve 8 dosya/ilan sınırıyla `DATA_DIR/media/` altında saklanır; medya indirme isteği çalışma alanı üyeliği gerektirir. Mesajdan aktarım, metin kurallarıyla bazı alanları ön doldurur; kullanıcı kontrolü gerekir ve AI servisi kullanmaz. Yinelenen ilan eşleşmesi deterministik alan kurallarıyla yapılır, gerçek AI doğrulaması değildir. Kaydedilen aramalar, kaydedilen ilanlar ve sohbet inceleme kuyruğu tarayıcıda kalır; portföy, ekip, davetler ve ilan geçmişi SQLite'ta saklanır.

Parola sıfırlama, kurumsal kimlik sağlayıcısı, davetlerin e-posta ile teslimi, ödeme ve otomatik yedekleme henüz yoktur. Üretim dağıtımı için TLS sonlandırması ters proxy'de yapılmalı, `DATA_DIR` kalıcı bir diskte tutulmalı ve düzenli yedek alınmalıdır.

Teknik keşif notu: [WHATSAPP-FIZIBILITE.md](./WHATSAPP-FIZIBILITE.md) · Yol haritası: [ROADMAP.md](./ROADMAP.md)
