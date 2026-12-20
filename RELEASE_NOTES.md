# Sesli v0.3.2

- Tarayıcı bağlantı ayarlarının önbelleği dört dakikaya indirildi; bir saatlik TURN kimlikleri uzun açık kalan uygulamada yeni bağlantılarda yenilenir.

- Turnix ile aylık 10 GB ücretsiz TURN bağlantısı. Anahtar yalnızca Render'da tutulur; bir saatlik bağlantı kimlikleri sunucudan alınır. Canlıda iki uç arasında relay-only veri aktarımı doğrulandı.
- Android görüşmeleri için mikrofon foreground hizmeti, görüşme bildirimi ve işlemci uyanıklığı. Kanaldan ayrılınca veya sayfa kapanınca hizmet durdurulur; bildirim mevcut görüşme ekranına döner.
- Android 12+ için Bluetooth, hoparlör, ahize ve kulaklık çıkışı seçimi; önceki Android sürümlerinde temel çıkış seçimi. Aygıt izni yalnızca kullanıcı ses çıkışını seçtiğinde istenir.
- Android'de güvenilir kaynaktan dosya indirme ve HTTP hata ekranı. Native iletişim yalnızca ana belgeye verilen MessagePort ile sağlanır.
- Windows için gerçek mikrofon/sistem sesi öz denetimi (`Sesli.exe --media-self-test`). Kontrol ses saklamaz; sistem sesi testi sırasında başka uygulamada ses çalmalıdır.
- Windows x64/ARM64, Debian/Ubuntu ve aynı kalıcı anahtarla imzalı Android APK güncellendi. İndirme sayfasına ARM64 bağlantısı eklendi.

## İndirmeler

- `Sesli-Kurulum.exe`: Windows x64.
- `Sesli-Kurulum-ARM64.exe`: Windows ARM64.
- `Sesli-Linux.deb`: Debian/Ubuntu; Chromium/Chrome/Edge uygulama penceresi.
- `Sesli-Android.apk`: Android 8+; v0.2 ve v0.3 ile aynı kalıcı imza anahtarı.
- `SHA256SUMS.txt`: indirmeleri doğrulamak için SHA256 özetleri.

Windows 11 / build 20348+ ve Edge WebView2 Runtime gerekir. Kurulum Authenticode imzalı değildir; SmartScreen uyarısı görülebilir.

## Doğrulama ve kalan sınırlar

10 tarayıcı testi geçti: RNNoise filtreleme, sesli/sessiz ekran aktarımı, yayın sesi enerjisi, izlemeyi bırakma, Windows paylaşılan tamponu ve Android iletişim köprüsü doğrulandı. Windows x64 donanım testinde mikrofon paketleri ve sistem sesi sinyali alındı; ses kaydedilmedi. Android release derlemesi ve APK imzası doğrulandı. GitHub Actions PostgreSQL testlerini ve tüm platform derlemelerini ayrıca çalıştırır.

Bağlı Android cihazı bulunmadığından Android arka plan görüşmesi ve Bluetooth gerçek cihazda doğrulanmadı. Android WebView ekran/sistem sesi göndermez; bunun için native MediaProjection/WebRTC istemcisi gerekir. iOS paketi yoktur. Onaylı Drive amblemi yeniden giriş beklediğinden mevcut ikonlar korunmuştur. Gerçek Linux ve ARM64 cihazlarında medya testi yapılmadı. Linux istemcisi tarayıcı uygulama penceresidir; ekran/sistem sesi desteği tarayıcı ve masaüstü portalına bağlıdır.

İstemciler `https://sesli-brkcvnt.onrender.com/` adresine bağlanır. Ücretsiz TURN kotasının dolması veya sağlayıcı kesintisi kısıtlı ağlardaki görüşmeleri etkileyebilir; ücretli plan açılmadı.
