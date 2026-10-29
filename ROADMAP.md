# Yol Haritası — Bürküt GYO

**Son güncelleme:** 29 Ekim 2026
**Durum:** Yerel geliştirme demosu. Canlı kullanıma hazır değil.
**Bu dosyanın amacı:** Nerede olduğumuzu kanıtla göstermek, bilinen borcu listelemek ve geliştirmeyi sıraya koymak.

---

## 1. Ürün nedir

Bürküt GYO, emlak ofislerinin WhatsApp gruplarında paylaşılan ilanları **tek bir aranabilir portföyde** toplamasını sağlar. Ürünün asıl iddiası arama değil, **tekilleştirmedir**: aynı daire beş farklı grupta on kişi tarafından paylaşılsa bile portföyde tek kayıt olur; kaynak gruplar, paylaşan kişiler ve fiyat değişimi o tek kaydın geçmişinde birikir.

Bu yüzden ürünün üç çekirdek nesnesi var:

| Nesne | Anlamı |
|---|---|
| **İlan** (listing) | Bir gayrimenkulün *değişmez kimliği*: tür, emlak türü, ilçe, mahalle, oda, alan |
| **Paylaşım** (share event) | O ilanın bir grupta, bir tarihte, bir kişi tarafından, bir fiyatla görülmesi |
| **Çalışma alanı** (workspace) | Bir ofis. İlanlar, gruplar, ekip ve medya ofise göre izole |

Her şey bu üçüne hizmet ediyor. Bir özellik bu üçünden birini güçlendirmiyorsa yol haritasında yeri yok.

---

## 2. Bugün gerçekte ne var

Kodun tamamı okundu; aşağıdaki tablo dosya/satır kanıtına dayanıyor.

### 2.1 Çalışan yetenekler

| Yetenek | Durum | Nerede |
|---|---|---|
| E-posta + parola girişi (scrypt, HttpOnly çerez, IP başına 10 deneme/15 dk) | Var | `server/api.mjs:329-362` |
| Çok ofisli veri izolasyonu (her sorgu `workspace_id` ile) | Var | `api.mjs:369-370` ve tüm sorgular |
| Rol modeli: owner / admin / member | Var | `api.mjs:27`, `:456-470` |
| Davet bağlantısı (tek kullanım, 7 gün, token hashli) | Var, e-posta teslimi yok | `api.mjs:446-466`, `App.tsx:602-608` |
| Yeni ofis oluşturma | Var | `api.mjs:281-291` |
| Mesaj yapıştır → alan çıkarımı → onaylı kayıt | Var (regex, AI yok) | `App.tsx:746-784` |
| WhatsApp `.txt` dışa aktarımını ayrıştırma | Var (ilk 500 aday) | `App.tsx:54-70` |
| Toplu kuyrukta olası-tekrar kümeleme (union-find) | Var | `App.tsx:72-152` |
| Otomatik ilan eşleştirme (aynı alan seti + alan farkı ≤ %15) | Var, deterministik | `api.mjs:142-148` |
| Paylaşım olayı kaydı + fiyat geçmişi | Var | `api.mjs:189`, `:509-518` |
| Medya yükleme (20 MB/dosya, 8 dosya, sihirli bayt doğrulama) | Var, yerel disk | `api.mjs:381-409` |
| Medya silme | Var | `api.mjs:411-418` |
| Filtreler, kayıtlı arama, kaydedilenler | Var, **tarayıcıda** | `localStorage` |
| Arayüz | Var | `src/App.tsx` (870 satır), `src/styles.css` (715 satır) |

### 2.2 Var olmayan ama var gibi görünenler

| Görünen | Gerçek |
|---|---|
| "Portföyde ara" | Arama **istemcide**, yalnızca o an bellekteki ilanlar üzerinde. Sunucu arama uç noktası yok. |
| "Akıllı ara" | Anahtar kelime eşleşmesi + "X milyon altı" kalıbı. AI yok, niyet anlama yok. |
| "Portföy güncel" / "Akış çalışıyor" | Sabit metin. Arka plan işi, izleme veya senkronizasyon yok. |
| "Kaydedildi" | `localStorage`. Cihaz/ofis değişince kaybolur, ekip göremez. |
| Dışa aktarım kuyruğu kalıcı | `localStorage`, 5 MB sınırına takılabilir, sessizce kaybolabilir. |
| Üretim dağıtımı | `npm run build` `dist/` üretir ama **onu servis edecek sunucu yok**. API sadece Vite dev plugin'i. |
| Sürüm kontrolü | `git status` → *not a git repository*. 1.500 satır kod, sıfır geçmiş. |

### 2.3 Bilinçli olarak yapılmayan

- WhatsApp'a otomatik bağlantı. `WHATSAPP-FIZIBILITE.md` kararı: doğrulanmış resmî yol yok, üretim varsayımı yapılmaz.
- QR ile hesap bağlama, WhatsApp Web okuma, yetkisiz istemci. Ürün kararı olarak reddedildi.
- Ham sohbet metnini varsayılan olarak saklamak. Şu an opt-in (`keepSourceMessage`, varsayılan kapalı) — doğru karar, korunmalı.

---

## 3. Mimari harita

```
                    ┌─────────────────────────────────────┐
   Tarayıcı         │  src/App.tsx  (React 18, tek dosya) │
                    │  ├─ tüm ekranlar ve modallar        │
                    │  ├─ ayrıştırma + kümeleme (istemci) │
                    │  └─ localStorage (3 anahtar)        │
                    └───────────────┬─────────────────────┘
                                    │ fetch /api/*
                    ┌───────────────▼─────────────────────┐
   Vite dev sunucu  │  server/api.mjs                     │
                    │  configureServer → /api middleware   │
                    │  (yalnızca `npm run dev` içinde)     │
                    └───────────────┬─────────────────────┘
                          ┌─────────┴──────────┐
                    ┌─────▼──────┐      ┌──────▼─────────┐
                    │ node:sqlite│      │ data/media/    │
                    │ WAL, FK on │      │ {workspace}/   │
                    └────────────┘      └────────────────┘

   src/data.ts ── sabit 13 ilan, 3 ofis, 112 grup adı ── hem "tohum" hem "ekran gerçeği"
```

**Mimarinin en zayıf halkası:** `src/data.ts` aynı anda üç iş yapıyor — tip tanımı, demo tohumu ve istemcinin gördüğü tek doğru kaynak. Sunucu `workspaces` tablosunda yalnızca id/isim/bölge/grup tutuyor (`api.mjs:16`); ilanların kendisi hâlâ fixture. Bu yüzden "yeni ofis oluştur" boş portföy açıyor, demo ofisler ise sunucudan değil koddan geliyor. İki kaynak birbirinden habersiz.

---

## 4. Teknik borç ve riskler

Önem sırasına göre. Her madde: **sorun → etki → çözüm yeri**.

### R1 · Sürüm kontrolü yok — *kritik*
1.500 satır, tek kopya, geçmiş yok. Yanlış bir düzenleme geri alınamaz.
→ `git init`, anlamlı ilk commit, `.gitignore` zaten var (data/, node_modules/, dist/ hariç tutulmuş — doğru).

### R2 · Üretim yolu yok — *kritik*
Derlenmiş istemciyi servis edecek, API'yi Vite dışında çalıştıracak süreç yok.
→ `server/app.mjs` (framework'süz istek işleyici) + `server/prod.mjs`; Vite yalnızca geliştirme.

### R3 · Çift veri kaynağı — *yüksek*
Fixture ile SQLite birbirinden bağımsız büyüyor; demo ile gerçek kayıt karışıyor (`is_custom` bayrağı bu ayrımı tutuyor ama istemci bunu bilmiyor).
→ Fixture'lar tek seferlik tohum betiğine dönüşsün, istemci yalnızca API'den okusun.

### R4 · Test yok — *yüksek*
En riskli kod (Türkçe sayı ayrıştırma, tekrar kümeleme, eşleştirme) tamamen test dışı. `possibleDuplicateMessageInfo` union-find içeriyor; sessiz hata üretmeye en müsait yer.
→ `vitest` + saf fonksiyonları `src/parse/` ve `shared/` altına taşıma.

### R5 · Portföy yönetimi yok — *yüksek*
İlan düzenlenemiyor, silinemiyor, durumu (satıldı / kiralandı / çekildi) tutulmuyor. Bir portföy aracı için bu eksik, "demo" değil.
→ Düzenleme + soft delete + `status` alanı + denetim kaydı.

### R6 · Arama ölçeklenmez — *orta*
Tüm ilanlar belleğe yüklenip istemcide filtreleniyor. 500 ilanda sorunsuz, 5.000'de donar.
→ Sunucu tarafı arama + sayfalama. (Not: Node'un gömülü SQLite'ında FTS5'in etkin olup olmadığı doğrulanmalı; değilse `LIKE` + indeksli kolonlarla başlanır.)

### R7 · Oturum ve deneme sayacı temizlenmiyor — *orta*
`sessions` tablosunda süresi geçmiş satırlar birikir; `loginAttempts` (`api.mjs:240`) süreç belleğinde, sınırsız büyür ve yeniden başlatmada sıfırlanır.
→ Periyodik temizlik, sayaç için üst sınır, üretimde ters proxy arkasında gerçek istemci IP'si.

### R8 · Medya hattı yok — *orta*
20 MB ham dosya doğrudan kartlara servis ediliyor. EXIF temizlenmiyor (konum sızabilir), küçük görsel üretilmiyor (yavaş kartlar), video için poster yok.
→ Yükleme anında yeniden boyutlandırma + EXIF strip + thumbnail.

### R9 · Hata mesajları iç detay sızdırıyor — *orta*
`api.mjs:523-525` ham hata metnini 500 yanıtında döndürüyor.
→ Dışarıya genel mesaj, sunucuya yapılandırılmış log.

### R10 · Denetim izi yok — *orta (yönetişim)*
Kimin fiyatı değiştirdiği yalnızca serbest metin `poster` alanında; `listing_shares` aktör id'si tutmuyor.
→ `audit_log(user_id, workspace_id, entity, action, before, after, at)`.

### R11 · Ofisler arası kişi verisi — *yönetişim*
`poster` (danışman adı) her ilan kaydında düz metin. Aynı ilan iki ofise aktarılırsa kişi adı da taşınır. `WHATSAPP-FIZIBILITE.md` bunu açıkça yasaklıyor.
→ Ham mesajı ayrı, saklama süreli tabloya al; kişi bilgisini ilanla değil paylaşımla ilişkilendir; varsayılan olarak maskele.

### R12 · Şema göçü elle — *düşük*
`PRAGMA table_info` kontrollü `ALTER TABLE` (`api.mjs:77-81`). İki sütun için yeterli, on için değil.
→ `PRAGMA user_version` tabanlı sıralı göç dosyaları.

---

## 5. Fazlar

Tahminler **tek geliştirici için kaba iş günü** aralığıdır; keşif çıktıkça değişir.

### Faz 0 — Temel güvence · 1–2 gün · ön koşul

Amaç: hızla ilerleyebilmek için geri dönebilme yeteneği.

- [ ] `git init`, `.gitattributes`, ilk commit; `README`'ye kısa katkı notu
- [ ] `vitest` kurulumu; `shared/` altına saf fonksiyon taşıma:
      `parseNumber`, `extractMessagePrice`, `parseWhatsAppExport`,
      `possibleDuplicateMessageInfo`, `matchesSavedSearch`, `sameListingIdentity`
- [ ] İlk test seti (hedef ≥ 25 vaka): Türkçe sayı biçimleri, `.txt` başlık kalıpları,
      union-find kümeleme sınır durumları, %15 alan toleransının iki ucu
- [ ] `npm run build` + `npm run preview` gerçekten açılıyor mu doğrula
- [ ] Kısa `ARCHITECTURE.md`: bugünkü akış, üç çekirdek nesne, bilinen sınırlar

**Kabul:** `npm test` yeşil; `git log` var; derleme çıktısı tarayıcıda açılıyor (API'siz).

---

### Faz 1 — Veri sahipliğini sunucuya taşı · 3–5 gün · ilk ürün işi

Amaç: tek doğru kaynak. R3'ü kapatır, sonraki her fazı ucuzlatır.

- [ ] `server/seed.mjs`: `src/data.ts` fixture'larını `is_custom = 0` olarak SQLite'a yaz
- [ ] `GET /api/workspaces/:id` ilanları yalnızca DB'den döndürsün
- [ ] İstemciden `offices`/`buyukcekmece`/`kadikoy`/`ankara` kaldırılsın; `src/data.ts` yalnızca tip + `formatPrice` kalsın
- [ ] Başlangıç ofisi `session.workspaces[0].id` olsun (sabit `'istanbul'` yerine — `App.tsx:175`)
- [ ] `PRAGMA user_version` tabanlı göç altyapısı (R12)
- [ ] Grup adları da ofisten gelsin; `groupNames` ihracı kaldırılsın (kullanılmıyorsa)

**Kabul:** Demo ofisler DB'den geliyor; yeni ofis boş portföyle açılıyor ve fixture sızıntısı yok; `src/data.ts` < 40 satır.

---

### Faz 2 — Portföy yönetimi · 5–8 gün · ürün değeri

Amaç: demo bir *vitrin* değil, danışmanın her gün kullandığı bir *defter* olsun.

- [ ] `PUT /api/workspaces/:id/listings/:listingId` — alan düzeyinde düzenleme
- [ ] `DELETE` + soft delete; `status`: `active · reserved · sold · rented · withdrawn · archived`
- [ ] Durum değişimi paylaşım geçmişine olay olarak yazılsın
- [ ] `GET /listings` — sunucu tarafı arama, filtre, sıralama, imleç tabanlı sayfalama
- [ ] Filtre durumunu URL'e yaz → paylaşılabilir bağlantı
- [ ] Kaydedilen aramalar ve kaydedilen ilanlar sunucuya taşınsın (ekip görsün, cihazdan bağımsız)
- [ ] Liste görünümü + sanallaştırma
- [ ] Fiyat geçmişi grafiği (veri zaten var, yalnızca görselleştirme eksik)

**Kabul:** 5.000 ilanla arama < 200 ms; silinen ilan listede görünmüyor ama geçmişi duruyor; düzenleme denetim kaydına düşüyor (Faz 4 ile bağlanır).

---

### Faz 3 — İlan toplama kalitesi · 5–7 gün

Amaç: çıkarımın doğruluğunu ölçülebilir hale getirmek.

- [ ] Altın test seti: 20–30 gerçek WhatsApp mesajı + beklenen alanlar
- [ ] Türkçe sayı/süre biçimleri: `4.850.000`, `4,85 milyon`, `4850 bin`, `48.500/ay`, `₺4.85M`
- [ ] Konum sözlüğü (İstanbul, Ankara ilçe/mahalle); belirsizse alanı "onay gerekli" işaretle
- [ ] Alan başına güven göstergesi: bulundu / tahmin / boş
- [ ] Eşleştirmede "neden eşleşti" açıklaması; eşik yapılandırılabilir
- [ ] Medya hattı (R8): yeniden boyutlandırma, EXIF strip, thumbnail, video poster
- [ ] Ayrıştırıcıyı sunucuya taşı (tek kod tabanı, istemci/sunucu aynı sonucu versin)

**Kabul:** altın sette alan doğruluğu ≥ %90; tekrar kümelemede yanlış pozitif oranı ölçülmüş ve raporlanmış.

---

### Faz 4 — Yönetişim ve KVKK · 4–6 gün · hukukla paralel yürür

Amaç: ofis verisini üretimde tutmanın hukuki zeminini kurmak.

- [ ] `audit_log` tablosu ve tüm mutasyonlarda kayıt (R10)
- [ ] Ham kaynak mesajı ayrı tabloya al; saklama süresi + otomatik silme (R11)
- [ ] Kişi bilgisini paylaşım olayına bağla, ilanda tutma; varsayılan maskeleme
- [ ] İlan silindiğinde medya dosyaları, snapshot'lar ve kuyruk kayıtları da silinsin
- [ ] Ofis verisini CSV/JSON olarak dışa aktarma
- [ ] Üye rolü değiştirme ve üyeyi çıkarma (bugün yok)
- [ ] Kaynak grubu sahipliği: kim ekledi, kim görebilir
- [ ] Ürün içi KVKK aydınlatma metni + grup üyelerine bilgilendirme taslağı

**Kabul:** her mutasyon denetim kaydında; silinen ilan saklama süresi sonunda tamamen yok; hukuk incelemesine hazır doküman seti.

---

### Faz 5 — Üretim · 6–10 gün

Amaç: kapalı pilot. Bu faz bitmeden gerçek ofis verisi girilmez.

- [ ] API'yi Vite'tan ayır (R2): `server/app.mjs` + `server/prod.mjs`, statik `dist/` servisi
- [ ] Yapılandırma: `.env`, `DATA_DIR`, `APP_ORIGIN`, `NODE_ENV`; çerez `Secure` üretimde
- [ ] Oturum temizliği, "tüm cihazlardan çıkış", deneme sayacı sertleştirme (R7)
- [ ] Parola sıfırlama (e-posta)
- [ ] Davet e-postası (README'de eksik olarak işaretli)
- [ ] Yedekleme: SQLite çevrimiçi yedek + medya kopyası + **geri yükleme tatbikatı**
- [ ] Gözlemlenebilirlik: yapılandırılmış log, `/health`, hata izleme
- [ ] Güvenlik: HSTS ve başlıklar, genişletilmiş hız sınırı, 500'de iç detay gizleme (R9)
- [ ] Playwright E2E: giriş → ilan ekle → eşleşme → medya → silme

**Kabul:** tek komutla ayağa kalkan kurulum; yedekten geri dönüş provası yapılmış; E2E yeşil.

---

### Faz 6 — WhatsApp entegrasyonu · BLOKLU · bağımlılık: Faz 5 + Meta onayı

Bu faz **takvimle değil, kapıyla** yönetilir. `WHATSAPP-FIZIBILITE.md` geçilmeden başlamaz.

Ön koşullar:
- [ ] Meta geliştirici uygulaması ve WhatsApp Business hesabıyla Groups API uygunluğu teyit (23 Eki 2026 kontrolü 429 ile başarısız)
- [ ] Mevcut, API dışında kurulmuş gruplara erişim için **yazılı** Meta doğrulaması
- [ ] KVKK: veri sorumlusu, saklama süresi, grup üyelerine bilgilendirme, silme akışı

Onay çıkarsa: webhook alıcı → mevcut ilan toplama hattına besleme (hazır, Faz 3 ile olgunlaşmış olur).
Onay çıkmazsa: ürün vaadi "danışman aktarır" olarak kalır — ki bugünkü akış tam da bu ve doğru tasarlanmış.

**Ara yol olarak araştırılmalı (onay gerektirmez):** WhatsApp'ın paylaş menüsüne hedef olarak eklenebilmek (Android intent / iOS share extension). Danışman mesajı "Paylaş → Bürküt" ile tek dokunuşta gönderir. Resmî, düşük riskli, vaadin %80'ini karşılar.

---

### Faz 7 — Önceliksiz fikirler

Fiyat trendi grafikleri · portföy analitiği (grupta görülen ama portföyde olmayan ilanlar) · alıcı–ilan eşleştirme · çoklu dil · PWA / mobil · fiyat uyarıları.

---

## 6. Değişmemesi gereken kararlar

Bu maddeler `WHATSAPP-FIZIBILITE.md` ve README'de gerekçelendirilmiş; her fazda korunmalı.

1. WhatsApp'a otomatik bağlantı, resmî erişim yazılı olarak doğrulanmadan **ürün varsayımı yapılmaz**.
2. QR ile hesap bağlama, WhatsApp Web okuma, yetkisiz istemci **hiçbir koşulda** eklenmez.
3. Her aktarım **insan onayından** geçer. Otomatik portföye yazma yok.
4. Ham mesaj varsayılan olarak **saklanmaz**; saklanacaksa açık seçimle.
5. Eşleştirme **deterministik** kalır; "AI birleştirdi" denmez. AI eklenirse öneri sunar, karar vermez.
6. Ofisler arası veri sızıntısı **olmaz** — her sorgu `workspace_id` ile.

---

## 7. Yapılmayacaklar

- Otomatik WhatsApp senkronizasyonunu demo bitince "nasılsa çalışır" varsaymak.
- Portföy yönetimi (Faz 2) tamamlanmadan gerçek ofis verisi almak.
- Fixture verisini üretim verisi gibi düşünmek.
- Ölçek sorununu (R6) erken çözmek: SQLite tek yazıcı, yerel disk tek örnek. İlk 50 ofise kadar tek sunucu yeterli; yatay ölçek gerekirse Postgres + nesne depolama kararı **o zaman** verilir.

---

## 8. Önerilen başlangıç

**Faz 0 + Faz 1 birlikte, 4–7 iş günü.** Gerekçe: Faz 0 geri dönüş yeteneği verir, Faz 1 ise sonraki her fazın üzerine kurulacağı tek doğru kaynağı kurar. İkisi ayrı yapılırsa Faz 2 boyunca fixture/SQLite ikilemiyle boğuşulur.

Sıralama gerekçesi özeti:

| Faz | Neden bu sırada |
|---|---|
| 0 | Testsiz dedupe kodu değiştirilemez; gitsiz kod düzeltilemez |
| 1 | Çift veri kaynağı her yeni özelliği iki kez yazdırır |
| 2 | Ürünün "defter" olma iddiası buradan başlar |
| 3 | Kalite, ürünün kabul edilmesinden sonra değil, pilot öncesi |
| 4 | Hukuki zemin olmadan gerçek veri alınamaz |
| 5 | Pilot kapısı |
| 6 | Ticari/hukuki onaya bağlı, takvimle değil kapıyla |
