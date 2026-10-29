# Bürküt GYO · İlan Portföyü Demosu

WhatsApp gruplarında paylaşılan ilanları tek portföyde arama fikrini gösteren, örnek verilerle çalışan çok ofisli web demosu.

## Çalıştırma

```bash
npm install
npm run dev
```

Yerel API, Node.js 24'ün yerleşik SQLite modülünü kullanır.

## Demoda deneyin

- Giriş ekranında örnek hesapla devam edin: `demo@burkut.test` / `BurkutDemo2026!`.
- Arama kutusuna `Kağıthane'de 5 milyon altı, krediye uygun 2+1` yazıp Enter'a basın.
- Fiyat, metrekare, mahalle, kat, tapu ve kredi uygunluğu filtrelerini birlikte kullanın.
- `Kaydedilenler` menüsünden kaydettiğiniz ilanları ayrı listeleyin; seçiminiz tarayıcıda korunur.
- Arama ve filtrelerinizi adlandırıp çalışma alanına göre tarayıcıda saklayın; kaydedilmiş aramayı seçerek ölçütleri geri yükleyin. İçe aktarılan örnek ilan eşleşirse uygulama içi uyarı görünür.
- Kartlarda tekrar paylaşım sayısını ve ilan ayrıntılarında kaynak grup / paylaşan / fiyat geçmişini inceleyin.
- `Mesajdan ilan al` düğmesine basıp WhatsApp'tan seçtiğiniz mesajı yapıştırın. Fiyat, brüt/net m², oda, kat, bazı özellikler, tapu ve kredi ifadeleri metinden ön doldurulur; alanları kontrol edip düzeltin. Fotoğraf/video dosyalarını aynı formdan ekleyebilirsiniz; her çalışma alanında medya üyelik kontrolü arkasında saklanır ve ilanın ayrıntısında görüntülenebilir/silinebilir. Aynı tür, emlak türü, ilçe, mahalle ve oda düzeninde, alanı en fazla %15 farklı olan kayıt mevcut ilana eşleşir. Eşleşme arayüzde bulunamazsa sunucu da aynı ofisteki kayıtları SQLite işlemi sırasında kontrol eder. Yeni fiyat, kat, başlık, paylaşan kişi, grup ve açıklama güncel kayda yansır; paylaşım geçmişi korunur.
- `Sohbet dışa aktarımı` düğmesinden WhatsApp grubunu `.txt` olarak dışa aktarıp toplu inceleme kuyruğuna alın. İlan adaylarını gönderen/tarih/mesaj metninde arayın; bekleyen, olası tekrar, eklenen ve atlananları ayrı filtreleyin, listeyi 25'er kayıt halinde inceleyin. Olası tekrar uyarısı bilinen mahalle/ilçe, ilan türü, oda ve alan benzerliğini veya bilinmeyen konumlarda ayırt edici mesaj kelimelerinin yüksek benzerliğini kullanır; birden fazla mesajdan fiyat çıkarılabilirse fiyat aralığı gösterilir. Bu bir inceleme ipucudur, otomatik birleştirme kararı değildir. İlk mesajı portföye aldıktan sonra benzer bekleyen mesajlarda eşleşen ilan gösterilir; açıp fiyat ve alanları kontrol edin. Atlanan mesajı yeniden sıraya alabilir, eklenen mesajdan ilan detayına geçebilirsiniz. Kuyruk aynı tarayıcıda, çalışma alanı bazında kalır; işiniz bitince temizleyin. Medya içeren dışa aktarım ZIP'i otomatik okunmaz; ZIP'i açıp ilgili dosyaları ilan formunda seçin.
- Üstteki çalışma alanı menüsünden örnek ofisler arasında geçiş yapın.
- Çalışma alanı menüsünden yeni ofis oluşturun; isteğe bağlı ilk kaynak grubunu ekleyin.
- `Ekip ve erişim` ekranında üyeleri görün, yönetici/danışman davet bağlantısı üretip kopyalayın ve bekleyen davetleri takip edin. Davet alan kişi bağlantıdan hesap açabilir veya mevcut hesabıyla giriş yapabilir.
- Aynı ekrandan yeni kaynak grupları ekleyin; grup listesi çalışma alanına kaydedilir.
- `Kaynak gruplar` bölümünde ofise özel grup akışını arayın ve **Tekrar paylaşımı simüle et** düğmesini kullanın. Yeni paylaşım mevcut ilana ve kaynak grubuna eklenir; ikinci simülasyonda fiyat geçmişi güncellenir.
- Kaynak grup satırındaki oka basarak o gruptan toplanan ilanları portföyde filtreleyin.

## Demo sınırları

İlan verileri örnektir ve WhatsApp'a otomatik bağlanılmaz. Toplu inceleme yalnızca WhatsApp'ın metin dışa aktarımını okur; arşiv ZIP'i otomatik ayrıştırılmaz, her mesajı danışman tek tek onaylar. Seçilen fotoğraf/video dosyaları en fazla 20 MB/dosya ve 8 dosya/ilan sınırıyla `data/media/` altında saklanır; medya indirme isteği çalışma alanı üyeliği gerektirir. İnceleme kuyruğundaki ham metinler tarayıcıda çalışma alanına göre saklanır; portföye aktarırken tam mesajı ilan açıklaması olarak saklamak ayrı ve varsayılanı kapalı bir seçimdir. Kayıt seçilirse çalışma alanının SQLite veritabanına yazılır ve o ofisin üyeleri görebilir. Mesajdan aktarım, metin kurallarıyla bazı alanları ön doldurur; kullanıcı kontrolü gerekir ve AI servisi kullanmaz. Özellik çıkarımı sınırlı anahtar kelimelere dayanır. Yinelenen ilan eşleşmesi deterministik alan kurallarıyla yapılır, gerçek AI doğrulaması değildir. Kaydedilen aramalar tarayıcıda çalışma alanına göre tutulur; uyarılar sadece kullanıcı bir mesajı demo ekranına aktarınca çalışır, arka planda izleme veya WhatsApp/push bildirimi yoktur. Aktarılan ilanlar ile paylaşım olayları SQLite `data/burkut-dev.sqlite` dosyasına yazılır. Yerel demo oturumu parola hash'i ve HttpOnly çerezi kullanır; ofis kayıtları üyelik kontrolünden geçer ve ofis kapsamına göre sorgulanır. Örnek hesap, üç demo çalışma alanına da üyedir. Kaydedilen ilanlar ve sohbet inceleme kuyruğu tarayıcıda kalır.

Bu, yerel geliştirme demosudur. Davet bağlantısı üretimi ve davet üzerinden hesap açma yerel prototip olarak çalışır; e-posta gönderimi yoktur, bağlantıyı davet eden kişi iletmelidir. Kayıt ekranı yalnızca davet bağlantısıyla açılır. Parola sıfırlama, kurumsal kimlik sağlayıcısı, üretim oturum yönetimi, davetlerin e-posta ile teslimi, ödeme, yedekleme ve üretim dağıtımı henüz yoktur; canlı SaaS olarak yayımlanmamalıdır. Kaynak gruplar ekranındaki bağlantı notu üretim öncesi resmi WhatsApp entegrasyon fizibilitesinin ayrıca doğrulanması gerektiğini belirtir.

Teknik keşif notu: [WHATSAPP-FIZIBILITE.md](./WHATSAPP-FIZIBILITE.md)
