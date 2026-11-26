# WhatsApp grup ilanlarını alma: fizibilite kararı

> Bu belge ilk planlama aşamasının araştırma notudur. Güncel uygulamada Baileys tabanlı, firma başına ayrı çalışan bir QR köprüsü vardır. Bu teknik uygulama, resmî Meta API erişiminin doğrulandığı anlamına gelmez. Mevcut kurulum için [köprü rehberini](whatsapp-bridge/README.md) kullanın.

**Kontrol tarihi:** 23 Ekim 2026  
**Karar:** Bürküt GYO'nun temel vaadi olan danışmanın mevcut WhatsApp gruplarını otomatik izleme, bugün doğrulanmış/resmî bir bağlantı olarak sunulamaz. WhatsApp entegrasyonunu bu varsayımla üretime taşımayın.

## 23 Ekim 2026 yeniden kontrolü

Meta'nın Groups API genel bakış, başlangıç ve mesajlaşma belgeleri bu oturumda doğrudan açılırken `429 Too Many Requests` döndürdü. Bu nedenle bu kontrolde Meta'nın teknik referansındaki uç nokta ve uygunluk şartlarını yeniden satır satır doğrulayamadım; aşağıdaki Groups API özeti önceki incelemenin sonucudur ve canlı hesap/Meta dokümanlarına erişimle tekrar teyit edilmelidir. Meta'nın 2025 tarihli iş mesajlaşması duyurusu, en azından Hindistan'daki ürün anlatımında Business App'i günlük grup sohbetleri; Business Platform API'yi ise otomasyon için ayırıyor. Bu duyuru mevcut gruplar için genel mesaj okuma yetkisi kanıtı sayılmaz: [Meta newsroom açıklaması](https://about.fb.com/news/2025/09/bringing-new-tools-to-help-businesses-boost-engagement-customer-support-and-discoverability/).

Meta'nın güncel Business Messaging Policy sayfası (23 Eylül 2026 güncelleme tarihli) içerik ve kişi bilgilerini toplama, kullanma ve paylaşma için gerekli bildirim, izin/rıza ve yasal uyum sorumluluğunu işletmeye veriyor; ayrıca müşteri sohbetinden alınan bilgilerin başka müşterilerle paylaşılmamasını şart koşuyor. Bu, ham sohbet metnini ofisler arasında ayırmayı, gereksiz ham metni saklamamayı ve saklama/silme davranışını kullanıcıya açık etmeyi ürün gereksinimi yapıyor: [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/).

## Bulgu

Meta'nın Groups API belgeleri, WhatsApp Business Platform kullanan bir işletmenin API üzerinden oluşturduğu gruplar, davet bağlantısı, katılımcıların katılması ve o grup içindeki mesajlaşma/webhook akışını anlatıyor. Bu, danışmanın kişisel veya WhatsApp Business uygulamasındaki mevcut gruplarına bağlanıp onları genel olarak okumakla aynı şey değil. Belgelenen model kullanıcıyı yeni bir API grubuna davet etmeye dayanıyor; mevcut üçüncü taraf emlak gruplarını içeri aktaran bir yetkilendirme akışı belgelenmiyor.

Groups API için işletme uygunluğu ve hesap gereksinimleri bulunuyor; bu ürün için kesin izin kapsamı ve uygunluk Meta hesabında doğrudan doğrulanmadan entegrasyon taahhüdü verilmemeli. Meta geliştirici sayfaları bu incelemede 429 yanıtı verdi; bu nedenle canlı uygulama hesabında izin/uygunluk testi henüz yapılmış değil.

WhatsApp Business politikası, içerik ve kişi bilgilerini toplama/kullanma/paylaşma için gerekli bildirim, izin ve rızaların alınmasını ve yürürlükteki mevzuata uyulmasını işletmeye yüklüyor. Ürün mesajları başka müşterilere aktarmamalı; ofisler arasında kaynak içerik ve telefon numarası sızıntısı engellenmeli.

## Ürün kararı

1. Mevcut demo verisi ve grup akışı simülasyondur; gerçek WhatsApp bağlantısı değildir.
2. İlk çalışan veri alım adımı, danışmanın açıkça seçip uygulamaya aktardığı bir ilan mesajı olmalı (ör. metni paylaşma/kopyalama veya dosya içe aktarma). Otomatik senkronizasyon ancak resmî erişim yolu Meta tarafından doğrulanırsa ayrıca ele alınmalı.
3. Aktarılan ham mesaj ofis hesabının sınırında işlenmeli; ilan alanları kaynak mesajdan çıkarılmalı, düşük güvenli alanlar kullanıcıya onaylatılmalı ve benzer ilanlar eşleşme adayı olarak gösterilmeli.
4. Harici WhatsApp Web oturumunu okuyan, QR ile hesap bağlayan veya yetkisiz istemci/otomasyon kullanan bir entegrasyonu ürün varsayımı yapmayın.

## Üretim öncesi doğrulama kapısı

- Meta geliştirici uygulaması, WhatsApp Business hesabı ve gerçek izinlerle Groups API başvurusu/uygunluğunu teyit edin.
- Meta'dan mevcut, API dışında kurulmuş grupların mesajlarına erişim izni ve webhook kapsamı hakkında yazılı doğrulama alın.
- KVKK ve iletişim/kişisel veri yükümlülükleri için veri sorumlusu, saklama süresi, kaynak grup üyelerine bilgilendirme ve silme akışlarını hukuk danışmanıyla netleştirin.

## Kaynaklar

- [Meta WhatsApp Groups API — genel bakış](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups)
- [Meta WhatsApp Groups API — başlangıç ve uygunluk](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/get-started)
- [Meta WhatsApp Groups API — grup mesajlaşması](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/groups-messaging)
- [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy/)
- [Meta newsroom: WhatsApp Business App günlük grup sohbetleri ve Business Platform otomasyonu (Hindistan duyurusu)](https://about.fb.com/news/2025/09/bringing-new-tools-to-help-businesses-boost-engagement-customer-support-and-discoverability/)
