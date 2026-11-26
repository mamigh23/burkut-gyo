# cPanel kurulumu

1. **Domains** altında `bürkütgyo.gemnative.com` alt alan adını kontrol edin. Panel ASCII ad istiyorsa `xn--brktgyo-n2ac.gemnative.com` kullanın. Alan adı HTTPS ile açılabilmeli.
2. **File Manager** ile hesabınızın ana dizininde `burkutgyo` klasörünü oluşturun. ZIP’i bu klasöre yükleyip çıkarın. `app.js`, `dist/` ve `server/` doğrudan bu klasörde görünmeli. Uygulama klasörünü `public_html` dışında tutun.
3. **Setup Node.js App → Create Application** ekranına şu değerleri girin. [cPanel CloudLinux kurulum belgesi](https://support.cpanel.net/hc/en-us/articles/1500000004602-How-to-create-a-NodeJS-application-via-CloudLinux)

   | Alan | Değer |
   | --- | --- |
   | Node.js version | 24.x |
   | Application mode | Production |
   | Application root | `burkutgyo` |
   | Application URL | `bürkütgyo.gemnative.com`, yol boş veya `/` |
   | Application startup file | `app.js` |

4. **Environment Variables → Add Variable** ile `BURKUT_OWNER_EMAIL`, `BURKUT_OWNER_NAME` ve `BURKUT_OWNER_PASSWORD` ekleyin. Kendi e-postanızı, adınızı ve en az 12 karakterlik yeni parolanızı kullanın. Değerleri panelde girin.
5. **Create** düğmesine basın. HTTPS adresinden giriş yapın. Giriş doğrulandıktan sonra bu üç değişkeni panelden kaldırıp değişiklikleri kaydedin ve uygulamayı yeniden başlatın. Oluşturulan hesap `burkutgyo/data/` içinde kalır.

Bu pakette site hazır derlenmiştir. Portföy boş başlar. Sürüm güncellerken `burkutgyo/data/` klasörünü koruyun.

## Platform yönetimini açma

1. Bu bir sürüm güncellemesiyse ZIP'i `burkutgyo` uygulama klasöründe çıkarın ve aynı adlı uygulama dosyalarını değiştirin.
2. cPanel'de **Setup Node.js App → burkutgyo → Environment Variables** bölümüne `BURKUT_PLATFORM_ADMIN_EMAIL` ekleyin. Mevcut hesabınızı kullanmak için giriş yaptığınız e-postayı yazın.
3. Ayrı bir yönetici hesabı istiyorsanız yeni e-postayla birlikte `BURKUT_PLATFORM_ADMIN_NAME` ve en az 12 karakterli `BURKUT_PLATFORM_ADMIN_PASSWORD` ekleyin. Kaydedip uygulamayı yeniden başlatın. İlk başarılı girişten sonra ad ve parola değişkenlerini kaldırabilirsiniz. Yetkinin devam etmesi için e-posta değişkenini koruyun.
4. Mevcut hesabınızla girişte **Profil ve ayarlar → Platform yönetimi** yolunu izleyin. Yalnızca platform yetkisi olan yeni hesap doğrudan yönetim panelini açar.

Önce firmanın adını, şehrini, kullanıcı limitini ve üyelik süresini belirleyin. Ardından o firmaya hesap ekleyip rol seçin. İlk hesaba **Firma sahibi** rolü vererek firmanın kendi davetlerini oluşturmasını sağlayabilirsiniz. Her firma üyesi limite dahildir. Bekleyen davetler kabul edildiğinde bir yer kullanır. Eski firmalara panelden limit tanımlayabilirsiniz.

**Firma üyeliği** bölümünden bitiş tarihini değiştirebilir veya **Süresiz** erişim verebilirsiniz. Tarihli üyelik, seçilen günün sonuna kadar Türkiye saatiyle geçerlidir. Mevcut firmalara güncellemeyle süresiz erişim atanır. Süre dolduğunda firma kullanıcıları girişte yenileme mesajı görür. Yetkili yönetici ileri bir tarih veya süresiz erişim kaydettiğinde portföy erişimi geri açılır.

Seçili firmanın **Kullanıcılar** bölümünden ad, e-posta ve firma rolünü düzenleyebilirsiniz. **Sil** işlemi seçili firmadaki erişimi kaldırır ve kullanıcı limitinde yer açar. Kaldırılan hesabı **Yeni kullanıcı → Mevcut hesabı ekle** ile firmaya geri alabilirsiniz.

Canlı alan adı ana sayfayı `public_html/burkutgyo.gemnative.com` dizininden sunuyorsa güncellemenin ön yüz ZIP'ini bu dizine, uygulama ZIP'ini `/home/gemnative/burkutgyo` dizinine çıkarın. Dosyalar güncellendikten sonra Node.js uygulamasını yeniden başlatın.

## WhatsApp

Her firma için kendi sahibi veya yöneticisi **WhatsApp kaynak akışı → Firma anahtarı oluştur** seçeneğini kullanır. Windows köprüsünde **4** seçilir, anahtar yapıştırılır ve firmanın QR kodu okutulur. Bir bilgisayarda aynı anda farklı firmalar için birden fazla köprü çalışabilir. Önce uygulama ve ön yüz paketlerini güncelleyin, ardından Windows köprüsü paketini çıkarın.

Site cPanel’de kalabilir. 7/24 aktarım için köprüleri Node.js 24 veya üzerini çalıştırabilen ayrı bir Linux sunucuda firma başına bir servis olarak başlatabilirsiniz. Güncel köprü Chrome gerektirmez. Linux kurulum adımları WhatsApp köprüsünün `README.md` dosyasındadır.
