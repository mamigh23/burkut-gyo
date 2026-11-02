# Yol Haritası — Bürküt GYO

**Son güncelleme:** 29 Ekim 2026
**Durum:** Yerel geliştirme demosu. Canlı kullanıma hazır değil.
**Bu dosyanın amacı:** Nerede olduğumuzu kanıtla göstermek, bilinen borcu listelemek ve geliştirmeyi sıraya koymak.

> **29 Ekim 2026 · 2 günlük çıkış turu tamamlandı.** Aşağıdaki "çalışan uygulama" hedefi için
> yapılanlar: git deposu, üretim sunucusu (`npm run serve`), `DATA_DIR`, demo verisinin
> SQLite'a tohumlanması (tek veri kaynağı), saf fonksiyon ayrımı + 33 birim testi,
> 8 uçtan uca tarayıcı testi, ilan düzenleme / durum / silme, ofis seçiminin kalıcılığı
> ve boş ofiste elle grup girme. Aşağıdaki faz listesi güncel durumu yansıtacak şekilde
> işaretlendi.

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

### R1 · Sürüm kontrolü yok — ✅ kapatıldı
`git init` + iki commit (baseline ve çalışan sürüm).

### R2 · Üretim yolu yok — ✅ kapatıldı
`server/prod.mjs` derlenmiş istemciyi ve API'yi tek süreçte sunuyor; `npm run serve`.

### R3 · Çift veri kaynağı — 🔶 kısmen
Demo ilanları artık `shared/offices.json` → `server/seed.mjs` ile SQLite'a yazılıyor ve
istemci yalnızca API'den okuyor. Kalan: `src/data.ts` içindeki fixture'lar
(ofis/grup listesi) ve `is_custom` alanının şema temizliği.

### R4 · Test yok — ✅ kapatıldı
33 birim testi (`npm test`) ve 8 uçtan uca tarayıcı testi (`npm run test:e2e`).

### R5 · Portföy yönetimi yok — 🔶 büyük ölçüde kapandı
Düzenleme, soft delete ve altı durumlu yaşam döngüsü çalışıyor. Kalan: durum değişikliğinin
paylaşım geçmişine olay olarak yazılması ve denetim kaydı.

### R6 · Arama ölçeklenmez — *orta*
Tüm ilanlar belleğe yüklenip istemcide filtreleniyor. 500 ilanda sorunsuz, 5.000'de donar.
→ Sunucu tarafı arama + sayfalama. (Not: Node'un gömülü SQLite'ında FTS5'in etkin olup olmadığı doğrulanmalı; değilse `LIKE` + indeksli kolonlarla başlanır.)

### R7 · Oturum ve deneme sayacı temizlenmiyor — *orta*
`sessions` tablosunda süresi geçmiş satırlar birikir; `loginAttempts` (`api.mjs:240`) süreç belleğinde, sınırsız büyür ve yeniden başlatmada sıfırlanır.
→ Periyodik temizlik, sayaç için üst sınır, üretimde ters proxy arkasında gerçek istemci IP'si.

### R8 · Medya hattı yok — *orta*
20 MB ham dosya doğrudan kartlara servis ediliyor. EXIF temizlenmiyor (konum sızabilir), küçük görsel üretilmiyor (yavaş kartlar), video için poster yok.
→ Yükleme anında yeniden boyutlandırma + EXIF strip + thumbnail.

### R9 · Hata mesajları iç detay sızdırıyor — ✅ kapatıldı
500 yanıtları artık genel mesaj döndürüyor; ayrıntı sunucu log'una yazılıyor.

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

### Faz 0 — Temel güvence · ✅ tamamlandı (29 Eki 2026)

- [x] `git init`, ilk commit
- [x] `vitest` kurulumu; saf fonksiyonlar `src/parse.ts` altına taşındı
- [x] Test seti: 33 birim testi (Türkçe sayı biçimleri, `.txt` başlık kalıpları,
      union-find kümeleme, %15 alan toleransının iki ucu, konum/kredi filtreleri)
- [x] `npm run build` + üretim sunucusunda doğrulama
- [ ] Kısa `ARCHITECTURE.md` — README'nin "Mimari kısa not" bölümü geçici olarak kapsıyor

### Faz 1 — Veri sahipliğini sunucuya taşı · ✅ büyük ölçüde tamamlandı (29 Eki 2026)

- [x] Demo ofisler `shared/offices.json` üzerinden `server/seed.mjs` ile SQLite'a yazılıyor
- [x] İstemci ilanları yalnızca `/api/workspaces/:id` üzerinden okuyor
- [x] Ofis seçimi yenilemede korunuyor; yeni ofis boş portföyle açılıyor
- [x] `is_custom` ayrımı kaldırıldı: tohum ilanlar da düzenlenebilir/silinir
- [ ] `src/data.ts` hâlâ 124 satır fixture içeriyor (yalnızca ofis/grup listesi için okunuyor);
      tamamen kaldırılıp grup listesi sunucudan alınmalı
- [ ] `PRAGMA user_version` tabanlı sıralı göç dosyaları (bugün `PRAGMA table_info` kontrollü ALTER)

---

### Faz 2 — Portföy yönetimi · 🔶 kısmen tamamlandı (2 Kas 2026)

- [x] `PUT /api/workspaces/:id/listings/:listingId` — alan düzeyinde düzenleme
- [x] `DELETE` + soft delete; `status`: `active · reserved · sold · rented · withdrawn · archived`
- [x] İlan ayrıntısında düzenleme formu, durum menüsü ve onaylı silme
- [x] Durum/fiyat değişimi paylaşım geçmişine olay olarak yazılıyor
- [x] `GET /workspaces/:id` — sunucu tarafı arama, filtre, sıralama, imleç tabanlı sayfalama (arayüze bağlı: debounce + "daha fazla yükle")
- [x] Kaydedilen ilanlar (`/saved`, kullanıcıya özel) ve kayıtlı aramalar (`/searches`, ofise açık) sunucuda; 49 birim + 11 e2e testi yeşil
- [ ] Filtre durumunu URL'e yaz → paylaşılabilir bağlantı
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

### Faz 5 — Üretim · 🔶 kısmen tamamlandı (29 Eki 2026)

- [x] API'yi Vite'tan ayır: `server/prod.mjs`, `dist/` + `/api` tek süreçte (`npm run serve`)
- [x] `DATA_DIR`, `PORT`, `HOST`, `NODE_ENV`; çerez üretimde `Secure`
- [x] Uçtan uca testler (`npm run test:e2e`, 8 senaryo) ve birim testleri
- [ ] Oturum temizliği, "tüm cihazlardan çıkış", deneme sayacı sertleştirme (R7)
- [ ] Parola sıfırlama (e-posta)
- [ ] Davet e-postası
- [ ] Yedekleme betiği + **geri yükleme tatbikatı**
- [ ] Gözlemlenebilirlik: yapılandırılmış log, `/health`, hata izleme
- [ ] Güvenlik: HSTS ve başlıklar, genişletilmiş hız sınırı, 500'de iç detay gizleme (kısmen yapıldı)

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

## 8. Önerilen sonraki adım

Faz 0, 1'in büyük kısmı, Faz 2'nin çekirdeği ve Faz 5'in dağıtım ayağı 29 Ekim 2026'da
tamamlandı; uygulama artık `npm run serve` ile tek komutta çalışıyor, veri SQLite'ta kalıcı
ve düzenleme/silme çalışıyor. Sıradaki en yüksek değerli üç iş:

1. **Sunucu tarafı arama ve sayfalama** (R6, Faz 2) — ölçek sınırı burada başlıyor.
2. **Kaydedilen aramalar ve kaydedilen ilanlar sunucuda** (Faz 2) — ~~bugün cihaza bağlı, ekip göremiyor~~ ✅ 2 Kas 2026'da tamamlandı (`/saved`, `/searches`; 49 birim + 11 e2e yeşil).
3. **Yedekleme betiği ve geri yükleme tatbikatı** (Faz 5) — gerçek veri girmeden önce.

Sıralama gerekçesi:

| Faz | Neden bu sırada |
|---|---|
| 0 | ✅ Tamamlandı: testsiz dedupe kodu değiştirilemez; gitsiz kod düzeltilemez |
| 1 | ✅ Büyük ölçüde: çift veri kaynağı her yeni özelliği iki kez yazdırıyordu |
| 2 | 🔶 Ürünün "defter" olma iddiası buradan başlar; çekirdeği çalışıyor |
| 3 | Kalite, ürünün kabul edilmesinden sonra değil, pilot öncesi |
| 4 | Hukuki zemin olmadan gerçek veri alınamaz |
| 5 | 🔶 Pilot kapısı; dağıtım ayakta, yedekleme/gözlemlenebilirlik eksik |
| 6 | Ticari/hukuki onaya bağlı, takvimle değil kapıyla |
