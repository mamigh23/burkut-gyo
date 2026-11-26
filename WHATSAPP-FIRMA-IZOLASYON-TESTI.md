# WhatsApp firma ayrımı kontrolü — 19 Kasım 2026

Kontroller geçici veritabanlarında ve geçici WhatsApp kimlikleriyle yapıldı. Canlı Yıldırım Yapı oturumu bu testlerde kullanılmadı. Test ilanları canlı portföye eklenmedi.

## Yapılan kontroller

Son doğrulama: **82 birim testi**, **2 entegrasyon testi** ve **iki firmalı gerçek QR kontrolü** başarılı.

| Senaryo | Sonuç |
|---|---|
| İki ayrı köprü süreci aynı anda aynı uygulamaya bağlanır | Geçti |
| İki firma için aynı anda iki farklı gerçek WhatsApp QR kodu üretilir | Geçti; gerçek WhatsApp sunucusu ve gerçek uygulama API'si kullanıldı |
| Aynı grup kimliği ve mesaj kimliği iki firmanın kendi portföyüne gelir | Geçti; her firmada ayrı ilan oluştu |
| Aynı video iki firmaya gelir | Geçti; ayrı medya kimlikleri ve firmaya bağlı indirme adresleri oluştu |
| A kullanıcısı B'nin ilanını veya medyasını ister | 403 ile reddedildi |
| B, kendi medya adresine A'nın medya kimliğini yazar | 404 ile reddedildi |
| A anahtarı B'nin aktarım adresine yazmaya çalışır; tersi de denenir | 401 ile reddedildi |
| Doğru firma anahtarı başka köprü süreç kimliğiyle kullanılır | 403 ile reddedildi |
| Aynı firmaya ikinci köprü süreci açılır | 409 ile reddedildi |
| A ilanının fiyatı değişir | B'nin fiyatı ve geçmişi değişmedi |
| İki firmanın portföyü ayrı tarayıcı oturumlarında aynı anda açılır | Her ekranda kendi fiyatı ve firma adı göründü; diğer firmanın verisi görünmedi |
| Aynı mesaj yeniden aktarılır | Her firmanın kendi ilanı tek kayıt kaldı; video çoğalmadı |
| İki firmanın aktarımı geçici olarak durur, aynı kimlikli mesajlar kuyrukta kalır | Dosya adları aynı olsa da klasörler ayrı kaldı |
| Yalnızca A'nın bekleyen kuyruğu yeniden gönderilir | B'nin kuyruğu ve portföyü değişmedi |
| A'nın WhatsApp bağlantısı kapatılır | B bağlı kaldı ve yeni fiyat güncellemesi almaya devam etti |
| A'nın anahtarı iptal edilir | B anahtarı ve bağlantısı çalışmaya devam etti |
| B köprü süreci kapatılıp yeniden açılır | B'nin WhatsApp kimliği ve kendi mesaj geçmişi korundu |
| İstanbul ve diğer iki firma aynı veri kökünü kullanır | Oturum, QR, geçmiş ve kuyruk yolları farklı kaldı |
| Başka firma veya başka uygulama aynı oturum klasörünü kullanmaya çalışır | Eklenen klasör kimliği kontrolü erişimi durdurdu |

## Test yönteminin sınırı

Mesaj aktarım testinde WhatsApp olayları kontrollü olarak üretildi. Kimlik dosyaları, mesaj dönüştürme, geçmiş önbelleği, video aktarımı, kalıcı kuyruk ve HTTP API'si uygulamanın gerçek kodunu kullandı; köprüler ayrı Node süreçlerinde çalıştı.

İki gerçek QR kodunun eş zamanlı alınması ayrıca doğrulandı. İkinci WhatsApp hesabı bulunmadığı için **iki farklı telefonla eşleştirilmiş iki gerçek hesabın aynı anda mesaj alması henüz doğrulanmadı**. Bu kontrolün geçtiği iddia edilmez.

Her firma için bir köprü süreci gerekir. Firma içindeki kullanıcılar bu firmanın ortak portföyüne erişir; her kullanıcı için ayrı WhatsApp bağlantısı açılmaz. Bu kontroller çok sayıda firma için kapasite veya kesintisiz çalışma garantisi değildir.

## Tekrar çalıştırma

Tam proje kökünde:

```powershell
npm ci --prefix whatsapp-bridge --omit=optional
npm test
npx playwright test e2e/whatsapp-companies.spec.ts e2e/whatsapp-isolation.spec.ts
node whatsapp-bridge/scripts/verify-qr.mjs --two-companies
```

Son komut internet erişimi ve tam projenin `server/` kaynaklarını gerektirir. Canlı firma anahtarı kullanılmaz. Test hesapları, veritabanı ve QR oturumları geçici dizinlerde oluşturulur.
