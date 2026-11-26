<p align="center">
  <img src="public/favicon.svg" width="76" height="76" alt="Bürküt GYO logosu" />
</p>

<h1 align="center">Bürküt GYO</h1>

<p align="center"><strong>WhatsApp gruplarındaki emlak ilanlarını aranabilir bir portföyde toplayan, firma bazında çalışan gayrimenkul SaaS uygulaması.</strong></p>

Danışman, üyesi olduğu gruplardaki ilanları uygulamada arar; fiyatı, konumu, özellikleri ve paylaşan kişiyi tek ekranda inceler. Tekrar paylaşımlar mevcut ilanla eşleştirilir, değişen bilgiler ve kaynaklar geçmişte tutulur. Her firmanın kullanıcıları, portföyü ve WhatsApp bağlantısı kendi çalışma alanına bağlıdır.

## Neler yapar?

- **Grup ilanlarını toplar.** QR ile eşleştirilen WhatsApp hesabının grup mesajları ve telefondan sağlanan geçmiş işlenir. Fotoğraf ve videolar ilgili ilana eklenir.
- **İlan bilgilerini çıkarır.** Fiyat, konum, oda, brüt/net metrekare, kat, özellikler, tapu, kredi uygunluğu ve mesajda bulunan diğer bilgiler ayrıştırılır. Eksik alanlar **Belirtilmemiş** gösterilir.
- **Tekrarları ve değişiklikleri izler.** Yeniden gelen mesajlar tekilleştirilir; eşleşen ilanların kaynak grupları, paylaşanları ve fiyat geçmişi korunur.
- **Aramayı kolaylaştırır.** Doğal dilde arama, fiyat/metrekare aralıkları, konum, oda, kat, tapu, kredi ve durum filtreleri; sıralama, sayfalama, kaydedilenler ve kayıtlı aramalar bulunur.
- **SaaS yönetimi sunar.** Platform yöneticisi firmaları ve kullanıcıları oluşturur; kullanıcı limitlerini, rolleri ve süreli/süresiz erişimi yönetir. Süresi dolan firmalarda yenileme bildirimi gösterilir.
- **Firma verilerini ayırır.** Aktarım anahtarları, köprü süreçleri, WhatsApp oturumları, mesaj geçmişleri, kuyruklar ve medya erişimi firmaya bağlıdır.

## Kullanım akışı

```mermaid
flowchart LR
    A[Danışmanın WhatsApp grupları] --> B[Firmaya özel WhatsApp köprüsü]
    B --> C[Firma anahtarı ve erişim kontrolü]
    C --> D[İlan ayrıştırma ve tekrar eşleştirme]
    D --> E[Firmanın portföyü ve medya dosyaları]
    E --> F[Firmanın yetkili kullanıcıları]
```

Her firma için **ayrı bir köprü süreci ve ayrı bir WhatsApp eşleştirmesi** gerekir. Aynı firmadaki kullanıcılar ortak portföyü kullanır. Başka firmanın anahtarıyla aktarım ve üyelik olmadan ilan/medya erişimi reddedilir.

## Teknoloji

| Katman | Altyapı |
| --- | --- |
| Web arayüzü | React 18, TypeScript, Vite, CSS, Lucide |
| Uygulama sunucusu | Node.js 24+, HTTP API |
| Kalıcı veri | Node.js `node:sqlite`, firma kapsamlı kayıtlar |
| WhatsApp köprüsü | Baileys, QR eşleştirmesi, bağımsız Node süreci |
| Doğrulama | Vitest, Playwright, iki firmalı aktarım ve QR kontrolleri |
| Yayın | Linux/systemd veya cPanel Node.js; HTTPS üzerinden erişim |

## Yerelde çalıştırma

**Gereksinim:** Node.js 24 veya üzeri ve npm.

```sh
npm ci
npm run dev
```

Vite'ın gösterdiği adresi açın. Geliştirme ortamındaki hesap: `demo@burkut.test` / `BurkutDemo2026!`. Bu hesap üretimde kullanılamaz. İlan örnekleri yalnızca otomatik testlerin geçici veritabanlarına eklenir.

### WhatsApp bağlantısı

Köprü paketlerini kurun:

```sh
npm ci --prefix whatsapp-bridge --omit=optional
```

Windows'ta proje klasöründe:

```powershell
.\WhatsApp-Yayin-Koprusu.cmd
```

**4** seçin, firmanın **WhatsApp kaynak akışı** ekranından üretilen anahtarını girin ve aynı ekrandaki QR kodunu okutun. Kayıtlı bağlantıyı kullanmak için anahtar sorusunda Enter'a basın. Windows başlatıcısı doğrulanan anahtarı mevcut Windows kullanıcısına özel şifrelenmiş biçimde saklar.

Birden fazla firma için ayrı köprü pencereleri/süreçleri kullanılır. Köprü Chrome gerektirmez. Sürekli aktarım için köprü sürecinin çalışmaya devam etmesi gerekir.

Ayarlar, grup filtresi, geçmiş sınırları ve Linux servisleri: [WhatsApp köprüsü rehberi](whatsapp-bridge/README.md).

## Platform yöneticisi ve yayın

Üretim ayarlarının başlangıcı [.env.example](.env.example) dosyasıdır. Kendi özel ortam dosyanızda yönetici e-posta, ad ve parolasını tanımlayın. Yönetici parolası en az 12 karakter olmalıdır; gerçek değerler depoya eklenmez.

```sh
npm run build
node --env-file=.env server/prod.mjs
```

Sunucu derlenmiş `dist/` klasörünü ve API'yi aynı süreçte sunar; varsayılan adres `127.0.0.1:4173` olur. Üretimde HTTPS gerekir. `DATA_DIR`, veritabanı ve medyayı tutan kalıcı dizine ayarlanmalıdır.

Platform yöneticisi hesabı `BURKUT_PLATFORM_ADMIN_EMAIL`, `BURKUT_PLATFORM_ADMIN_NAME` ve ilk kurulumda `BURKUT_PLATFORM_ADMIN_PASSWORD` ile oluşturulabilir. İlk kurulumdan sonra ad/parola ayarları kaldırılabilir; platform yetkisi için e-posta ayarı korunur. Oluşmuş hesabın parolası ortam değişkeni değiştirilerek sıfırlanmaz.

- [Linux yayın rehberi](deploy/YAYIN.md)
- [cPanel kurulum rehberi](deploy/cpanel/KURULUM.md)
- [Örnek servis ayarları](deploy/production.env.example)

GitHub'a kaynak kod göndermek canlı hostingi otomatik güncellemez. Derleme, uygulama dosyaları ve kalıcı veriler yayın rehberine göre yönetilir.

## Testler

```sh
npm ci --prefix whatsapp-bridge --omit=optional
npm test
npm run build
npx playwright install chromium
npx playwright test
```

Firma ayrımını ayrı çalıştırmak için:

```sh
npx playwright test e2e/whatsapp-companies.spec.ts e2e/whatsapp-isolation.spec.ts
```

İki bağımsız gerçek QR kodunu geçici firmalarla doğrulamak için:

```sh
node whatsapp-bridge/scripts/verify-qr.mjs --two-companies
```

Testler geçici veritabanları kullanır. İlan/medya ayrımı, aynı mesaj kimliği, fiyat geçmişi, çapraz erişimin reddi, kuyruk kurtarma, anahtar iptali ve süreç yeniden başlatma kontrol edilir. [Firma ayrımı test raporu](WHATSAPP-FIRMA-IZOLASYON-TESTI.md), gerçek telefonlarla doğrulamanın kapsamını da açıklar.

## Kaynak yapısı

```text
src/                  Portföy, ilan ayrıntıları, profil ve platform yönetimi
server/               API, üyelik, kullanıcılar, SQLite ve ilan aktarımı
shared/               Sunucu ve arayüzün kullandığı derlenmiş arama modülü
whatsapp-bridge/      Firma başına WhatsApp bağlantısı ve aktarım kuyruğu
tests/                Birim testleri ve köprü test yardımcıları
e2e/                  Tarayıcı testleri ve geçici test verileri
deploy/               Linux ve cPanel yayın ayarları
public/               Logo ve favicon
```

## Mevcut kapsam

İlan ayrıştırma, tekrar eşleştirme ve arama uygulamadaki metin kurallarıyla çalışır; varsayılan olarak harici bir yapay zekâ servisi bağlı değildir. Yanlış eşleşmeler ve eksik bilgiler kullanıcı kontrolü gerektirebilir.

QR bağlantısı Baileys üzerinden WhatsApp Web protokolünü kullanır; Meta'nın resmî WhatsApp Business API entegrasyonu değildir. Geçmişin kapsamını WhatsApp'ın sağladığı veriler belirler; tüm eski mesajların getirileceği garanti edilmez.

Üyelik süresi ve kullanıcı limitleri yönetilebilir. Otomatik ödeme tahsilatı, faturalandırma, kendi kendine abonelik satın alma, parola kurtarma ve merkezi köprü işletimi sonraki geliştirme konularıdır. Aylık/yıllık üyelik ürünün ticari modelidir; ödeme sağlayıcısı henüz bağlı değildir.

Veritabanları, gerçek mesajlar/medyalar, WhatsApp oturumları, anahtarlar, günlükler ve yerel dağıtım ZIP'leri kaynak depoya dahil edilmez. `.gitignore` bu dosyaları dışarıda tutar.

## Yol haritası

[Geliştirme yol haritası](ROADMAP.md) · [İlk WhatsApp fizibilite notları](WHATSAPP-FIZIBILITE.md) · [Köprü rehberi](whatsapp-bridge/README.md)

Bu depo için ayrıca bir açık kaynak lisansı tanımlanmamıştır. Kullanılan üçüncü taraf paketlerin lisansları kendilerine aittir.
