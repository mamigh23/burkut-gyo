# Bürküt GYO yayın kılavuzu

Hedef alan adı **bürkütgyo.gemnative.com**. DNS ve TLS yapılandırmasındaki ASCII karşılığı **xn--brktgyo-n2ac.gemnative.com**.

Bu örnek Linux sunucuda Node.js 24 veya 26 LTS, kalıcı disk ve Caddy kullanır. Uygulama ve WhatsApp köprüsü ayrı Node süreçleridir. ZIP içindeki `dist/` hazır derlenmiştir. Ana uygulama başlatmak için npm paketi kurulumu gerekmez. [Node.js LTS sürümleri](https://nodejs.org/en/about/previous-releases)

## 1. Dosyaları ve ilk hesabı hazırlayın

Sunucuda `burkutgyo` adlı bir servis kullanıcısı oluşturun. ZIP’i `/opt/burkutgyo` altına açın. `/var/lib/burkutgyo/app` ve köprüyü kullanacaksanız `/var/lib/burkutgyo/bridge` klasörlerini bu kullanıcıya ait, yalnızca bu kullanıcının erişebileceği kalıcı dizinler olarak hazırlayın.

`deploy/production.env.example` dosyasını `/etc/burkutgyo/production.env` olarak kopyalayın. Dosyayı servis kullanıcısı okuyabilsin. Köprüyü açacaksanız aşağıdaki komutla üretilen değeri `INGEST_TOKEN` alanına yazın.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

İlk yönetici hesabı için aşağıdaki komutu Bash’te, `/opt/burkutgyo` klasöründe çalıştırın. Örnek e-posta ve adı kendi bilgilerinizle değiştirin.

```bash
read -rsp 'Yeni yönetici parolası: ' burkut_owner_password; printf '\n'
printf '%s\n' "$burkut_owner_password" | sudo -u burkutgyo node --env-file=/etc/burkutgyo/production.env server/create-owner.mjs 'yonetici@example.com' 'Ad Soyad'
unset burkut_owner_password
```

`deploy/burkutgyo.service` dosyasını `/etc/systemd/system/` altına kopyalayın. Node sistem PATH’inde bulunmalı. Ardından servisi etkinleştirin ve yerelden kontrol edin.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now burkutgyo
curl --fail http://127.0.0.1:4173/api/session
```

## 2. DNS ve HTTPS

`gemnative.com` DNS bölgesine `xn--brktgyo-n2ac` adlı bir **A kaydı** ekleyip sunucunun genel IPv4 adresine yönlendirin. Kullanılabilir genel IPv6 adresiniz varsa buna karşılık bir AAAA kaydı ekleyebilirsiniz. Sunucuda 80 ve 443 erişilebilir olmalı.

`deploy/Caddyfile` içindeki site bloğunu mevcut Caddy yapılandırmanıza ekleyin. Caddy, gelen HTTPS isteklerini `127.0.0.1:4173` üzerindeki uygulamaya iletir. `TRUST_LOCAL_PROXY=1` bu yapılandırmadaki istemci IP başlığıyla çalışır. Farklı bir ters vekil kullanıyorsanız başlığı kendiniz ayarlayın veya bu seçeneği kapatın. [Caddy HTTPS kurulumu](https://caddyserver.com/docs/quick-starts/https)

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

DNS yayıldıktan sonra [bürkütgyo.gemnative.com](https://xn--brktgyo-n2ac.gemnative.com) üzerinden giriş yapın. Yayında oturum çerezi HTTPS gerektirir.

## 3. WhatsApp aktarımını açın

`/opt/burkutgyo/whatsapp-bridge` klasöründe paketleri kurun. Güncel Baileys köprüsü Chrome veya Puppeteer gerektirmez.

```bash
cd /opt/burkutgyo/whatsapp-bridge
sudo -u burkutgyo npm ci --omit=optional
```

Birden fazla firma için `deploy/burkutgyo-whatsapp@.service` dosyasını `/etc/systemd/system/` altına kopyalayın. Her firma için `/etc/burkutgyo/whatsapp/<firma-kimliği>.env` dosyasında kendi `INGEST_TOKEN` anahtarını ve uygulamanın HTTPS `INGEST_URL` adresini tanımlayın. Tarayıcıdaki ilgili firmanın **WhatsApp kaynak akışı** ekranından QR kodunu okutun.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now burkutgyo-whatsapp@<firma-kimliği>
```

Her köprü bağlı WhatsApp oturumunu kullanır ve tek bir hedef firmaya aktarım yapar. Her firma için ayrı servis başlatın. `GROUP_ALLOWLIST` boşken erişebildiği gruplar taranır. Belirli gruplarla sınırlamak için virgülle ayrılmış grup adı parçalarını yazın. [Köprü ayarları](../whatsapp-bridge/README.md).

## Veri ve güncellemeler

- ZIP temiz kurulum içindir. Yerel veritabanı, ilan medyası ve WhatsApp oturumu ayrı tutulur.
- Mevcut portföyü taşımak isterseniz kaynak uygulama ve köprüyü durdurup SQLite dosyası ve `media/` klasörünü birlikte, özel bir kanal üzerinden yeni `DATA_DIR` dizinine kopyalayın. İlk yönetici komutunu taşıma tamamlandıktan sonra çalıştırın. Yerel demo hesabı üretimde oturum açamaz.
- Güncellemelerde `/opt/burkutgyo` altındaki uygulama dosyalarını değiştirin. Veritabanı, medya ve köprü oturumu kalıcı dizinlerinde kalır. Düzenli yedek için iki servisi durdurup uygulama veri dizinini ve ortam ayarlarını güvenli bir konuma kopyalayın.
- Hazır derlemeyi kaynak koddan yeniden üretmek için proje kökünde `npm ci` ve ardından `npm run build` çalıştırın.
