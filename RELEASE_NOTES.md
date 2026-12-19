# Sesli v0.2.0

- Hesaba özel sunucular, kalıcı ses/yayın ayarları, arkadaşlık ve onaylı davetler.
- Sunucu üyeleri için ayrılma; sahipler için sunucuyu silme.
- Ses kanalına tek tıkla katılım, RNNoise gürültü engelleme, yayını izlemeyi bırakma.
- Windows uygulamasında WASAPI süreç yakalama: diğer uygulamaların sesi yakalanır, Sesli'nin kendi sesleri dışarıda bırakılır. Windows 10 2004 veya sonrası ve Edge WebView2 Runtime gerekir. .NET çalışma zamanı pakete dahildir.
- Inter yazı tipi, daha okunaklı boyutlar ve daha az gereksiz arayüz güncellemesi.

## İndirmeler

- `Sesli-Kurulum.exe`: Windows x64 kurulumu, masaüstü ve Başlat menüsü kısayolları. Authenticode yayıncı imzası içermez.
- `Sesli-Linux.deb`: Debian/Ubuntu için tarayıcı uygulama penceresi. Chromium/Chrome/Edge gerekir; sistem sesi tarayıcı/portal desteğine bağlıdır.
- `Sesli-Android.apk`: Android 8+; kalıcı yeni imza anahtarıyla imzalandı. v0.1.0 yüklüyse önce kaldırılması gerekebilir. Android WebView ekran/sistem sesi paylaşımı desteklenmez; sesli sohbet ve yayın izleme kullanılabilir.
- `SHA256SUMS.txt`: paket özetleri.

Masaüstü ve APK istemcileri `https://sesli-brkcvnt.onrender.com` hizmetine bağlanır. Hesap ve sunucular cihazda değil hizmetin veritabanında saklanır. Gerçek Linux ve Android cihazları üzerinde çalıştırma doğrulaması yapılmadı.
