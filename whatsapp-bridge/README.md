# Bürküt GYO WhatsApp köprüsü 2

Firma anahtarıyla QR eşleştirmesi yapar, üye olunan grupların mesajlarını ve desteklenen fotoğraf/videoları ilgili firmanın portföyüne aktarır. Chrome, Puppeteer ve whatsapp-web.js kullanılmaz. Node.js 24 veya üzeri gerekir.

## Windows'ta başlatma

Proje klasöründe PowerShell açıp çalıştırın:

```powershell
.\WhatsApp-Yayin-Koprusu.cmd
```

**4** seçin ve firmanın **WhatsApp kaynak akışı** ekranındaki güncel bağlantı anahtarını yapıştırın. İlk bağlantıda aynı ekranda QR görünür. Telefonda **WhatsApp → Bağlı Cihazlar → Cihaz Bağla** yoluyla okutun. Sonraki başlangıçlarda **4**, kayıtlı oturumu kullanır. Baştan eşleştirmek için önce köprüyü Ctrl+C ile durdurup **5** seçin. Gereken paketler eksikse başlatıcı otomatik kurar.

Doğrulanan bağlantı anahtarı Windows kullanıcınıza özel şifrelenerek yerelde saklanır. Sonraki başlangıçta **4** seçip anahtar sorusunda **Enter** yeterlidir. Birden fazla kayıtlı firma varsa numarayla seçilir. Yeni anahtar üretirseniz bir kez yeni değeri yapıştırın. Şifreli kayıt başka bir bilgisayarda veya Windows kullanıcısında açılamaz.

Eski İstanbul kurulumu için cPanel `INGEST_TOKEN` ile **2**, yeniden eşleştirme için **3** kullanılabilir. Firma anahtarının yenilenmesi eski anahtarı geçersiz kılar.

Her firma ayrı bir köprü işlemi ve ayrı bir WhatsApp oturumu kullanır. Aynı firmadaki kullanıcılar ortak portföyü görür. Aynı firma için ikinci köprü açılırsa sunucu bunu reddeder. Ani kapanmada önceki köprünün kilidi en fazla 90 saniyede sona erer.

Birden fazla firma için aynı başlatıcıyı ayrı pencerelerde açıp her pencerede o firmanın anahtarını veya kayıtlı bağlantısını seçin. Bir pencereden firma değiştirilmez; diğer firmanın köprüsü ayrı süreçte çalışır. Sunucuda her firma ayrı `burkutgyo-whatsapp@<firma-kimliği>` servisiyle çalıştırılır. Firma kimliği anahtardan çıkarılır; başka bir firmanın kimliğiyle başlatma reddedilir.

## Mesajlar ve geçmiş

- Boş grup listesi filtresi, arşivdekiler dahil üye olunan grupları kapsar. Özel sohbetler portföye veya grup geçmişi önbelleğine alınmaz.
- İlk eşleştirmede WhatsApp'ın telefondan sağladığı geçmiş parça parça gelir. Yeni geçmiş geldikçe tekrar taranır. WhatsApp'ın sağlamadığı eski mesajlar için tam geçmiş garantisi verilmez.
- Varsayılan olarak son 30 gün, grup başına en yeni 200 mesaj taranır. Canlı grup mesajları ayrıca izlenir. WhatsApp'ın gönderdiği ek geçmiş için uygun gruplarda geçmiş isteği yapılır.
- Tekrarlar sunucudaki mevcut ilan eşleştirmesinden geçer. Eksik ilan alanları **Belirtilmemiş** görünür.
- Fotoğraf ve videoların açıklamaları okunur. Aynı gönderenin açıklamadan önceki 90 saniye veya sonraki 15 dakika içindeki başlıksız medyası ilanına bağlanır. Dosya sınırı 40 MB'dır; WhatsApp'tan indirilemeyen medya, metin ilanın aktarımını engellemez.
- Sunucu kesintisinde aktarım kuyruğunda kalan mesajlar tekrar denenir. QR yenilenmesi, geçici ağ kesintisi, eşleştirme sonrası yeniden bağlantı ve çıkış olayları ayrı işlenir.

## Kalıcı veriler

Windows başlatıcısı verileri proje içindeki `data/whatsapp-live-bridge/` altında saklar. İstanbul verileri bu köktedir; diğer firmalar `firms/<firma-kimliği>/` altındadır. Her firma dizininde:

- `.socket_auth/<oturum-adı>/`: WhatsApp eşleştirme bilgileri.
- `group-history-<oturum-adı>.sqlite`: son 30 günlük, grup başına en çok 2000 mesaj içeren yeniden tarama önbelleği.
- `.ingest-outbox/`: teslim edilmemiş mesaj ve medya. Teslim edilenler silinir, yedi gün bekleyenler temizlenir.
- `qr.html`: QR beklenirken yerelde gösterilebilir; bağlantı kurulunca kaldırılır.

Yeni QR istendiğinde önceki eşleştirme aynı firmanın dizininde `*-previous-*` adıyla saklanır. Bu dizinler özel oturum ve mesaj verileri içerir; dağıtım ZIP'ine dahil edilmez. Her firmanın verileri ayrı tutulur.

`.connection-scope.json`, klasörün hangi firmaya ve uygulamaya ait olduğunu anahtar içermeden kaydeder. Başka firma veya başka uygulama aynı oturum klasörünü kullanmaya çalışırsa köprü durur. Firma verilerini klasörleri birleştirerek taşımayın.

## Linux'ta sürekli çalıştırma

Köprüyü `/opt/burkutgyo/whatsapp-bridge` altında açıp `npm ci --omit=optional` çalıştırın. Node.js 24 veya üzeri ve yazılabilir kalıcı disk gerekir.

`deploy/burkutgyo-whatsapp@.service` dosyasını kullanın. Her firma için `/etc/burkutgyo/whatsapp/<firma-kimliği>.env` dosyasına `INGEST_TOKEN=<tam firma anahtarı>` ve `INGEST_URL=https://burkutgyo.gemnative.com` yazın. Servis kullanıcısı bu dosyayı okuyabilmeli ve `/var/lib/burkutgyo/bridge` dizinine yazabilmeli.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now burkutgyo-whatsapp@<firma-kimliği>
```

Firma yöneticisi uygulamadaki QR kodunu okutur. Köprü sürekli çalışan bir Node süreci gerektirir; cPanel'in yalnızca web isteği geldiğinde çalışan uygulama yapısı tek başına sürekli köprü çalıştırmaz.

## Ayarlar

| Değişken | Varsayılan | İşlev |
|---|---|---|
| `INGEST_TOKEN` | Zorunlu | Firma bağlantı anahtarı veya eski İstanbul anahtarı |
| `INGEST_URL` | `http://127.0.0.1:4173` | Uygulamanın adresi; uzak sunucuda HTTPS gerekir |
| `WORKSPACE_ID` | Firma anahtarından; eski anahtarda `istanbul` | Hedef firma; anahtarla uyuşması doğrulanır |
| `BRIDGE_DATA_DIR` | Projenin `data/whatsapp-live-bridge` dizini | Kalıcı verilerin kökü |
| `SESSION_ID` | `group-monitor-session` | Firma içindeki oturum adı |
| `BRIDGE_RESET_AUTH` | `0` | `1` ise başlangıçta seçili firmanın eşleştirmesini yeniler |
| `GROUP_ALLOWLIST` | Boş, tüm gruplar | Virgülle ayrılmış grup adı parçaları |
| `BACKFILL` | `true` | Telefon geçmişini geldikçe tara |
| `BACKFILL_LIMIT` | `200` | Grup başına tarama sınırı; en çok 2000 |
| `BACKFILL_DAYS` | `30` | Geçmiş penceresi; en çok 365 gün |

## Doğrulama

Tam proje kaynak kodunun kökünde `npm test` mesaj, medya, tekrar, kuyruk, firma ayrımı ve bağlantı yaşam döngüsünü kontrol eder. `node whatsapp-bridge/scripts/verify-qr.mjs --two-companies` geçici uygulama veritabanında iki firma ve iki bağımsız gerçek WhatsApp QR kodu oluşturur. Bu doğrulama betiği ana uygulamanın `server/` kaynaklarını da gerektirir; yalnızca köprü ZIP'iyle çalıştırılmaz.

`npx playwright test e2e/whatsapp-companies.spec.ts e2e/whatsapp-isolation.spec.ts`, iki ayrı köprü sürecini gerçek uygulama API'sine karşı kontrollü WhatsApp mesajlarıyla çalıştırır. Aynı mesaj/grup/medya kimlikleri, fiyat geçmişi, erişim ihlali, kuyruk kurtarma, anahtar iptali, oturum kapatma ve süreç yeniden başlatma kontrol edilir. Gerçek iki telefonla eşzamanlı mesaj alma ayrıca doğrulanmalıdır.

Bağlantı paketi [Baileys](https://github.com/WhiskeySockets/Baileys) kullanır. Bu, Meta'nın resmi WhatsApp Business API'si değildir.
