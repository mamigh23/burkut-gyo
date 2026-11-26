# Bürküt GYO yol haritası

Bürküt GYO, WhatsApp gruplarındaki emlak ilanlarını ofis bazında aranabilir bir portföyde toplar. Aynı ilan yeniden paylaşılırsa kaynak ve fiyat geçmişi tek kayıtta birikir. Danışman portföyden ilanı bulur ve kaynağını kontrol eder.

## Bugünkü durum

- Portföyde arama, filtreleme, kayıtlı aramalar, ilan düzenleme, durum değişikliği ve paylaşım geçmişi çalışıyor.
- Ofisler ayrı veri alanlarına sahip. Ekip erişimi ve davetler çalışma alanına bağlı.
- WhatsApp köprüsü QR ile eşleşiyor. Grup geçmişi ve canlı mesajlar işleme hattına giriyor. İlan olarak tanınan mesajlar kaydediliyor, eksik alanlar “Belirtilmemiş” görünüyor.
- Yerel aktarım kuyruğu kesintilerde yeniden deniyor. Bağlantı ekranında işlenen ve atlanan mesajlar gösteriliyor.
- Ayarlar ekranından WhatsApp bağlantısına, kaynak gruplara, ekibe ve hesap işlemlerine ulaşılabiliyor.
- Platform yönetiminde firma oluşturma, kullanıcı düzenleme/kaldırma, kullanıcı limitleri ve tarihli/süresiz üyelik yönetimi bulunuyor.
- Firma başına Baileys köprüsü, ayrı oturum ve aktarım kuyruğu kullanılıyor. İki firmalı kontrollü aktarım ve eş zamanlı iki gerçek QR kontrolü geçti. [Firma ayrımı test raporu](WHATSAPP-FIRMA-IZOLASYON-TESTI.md).

## Öncelik sırası

| Sıra | İş | Tamamlanma ölçütü |
| --- | --- | --- |
| 1 | İki gerçek WhatsApp hesabıyla eş zamanlı pilot | Tek hesapta gerçek aktarımın ve iki firmalı kontrollü testin ardından, iki farklı telefonla mesaj/medya akışı aynı anda doğrulanır. |
| 2 | Eksik ve belirsiz ilanları incelemeye aç | İlan olabilecek mesajlar kaybolmaz. Danışman eksik bilgileri düzeltip kaydı onaylayabilir. Sohbet ve alıcı talepleri portföye otomatik girmez. |
| 3 | Tekilleştirme ve fiyat geçmişini iyileştir | Farklı gruplardaki tekrar tek ilana bağlanır. Benzer iki daire ayrı kalır. Eski paylaşım yeni fiyatın üzerine yazmaz. |
| 4 | Portföyde günlük kullanımı kolaylaştır | Mobilde filtre ve kaynak kontrolleri rahat kullanılabilir. İlanlar kaynak, tarih ve durumla bulunabilir. Aktarım durumu doğrudan Ayarlar’dan görülebilir. |
| 5 | Pilot işletim ve veri koruma | Ofis yetkileri, yedek ve geri yükleme, kaynak verisi saklama ve silme işlemleri doğrulanır. |

## Ayrı kararlar

WhatsApp Web köprüsü yerel pilotta kullanılabilir. Üretim için resmî WhatsApp erişimi ve veri işleme kapsamı ayrıca değerlendirilir. [WhatsApp fizibilitesi](WHATSAPP-FIZIBILITE.md)

Firma başına kullanıcı limiti ve süreli/süresiz erişim yönetimi uygulanmıştır. Sonraki ticari aşama aylık/yıllık paketler, ödeme sağlayıcısı, faturalandırma ve otomatik yenileme akışlarıdır. Merkezi köprü işletimi ve yedek/geri yükleme doğrulamaları pilotun parçasıdır.
