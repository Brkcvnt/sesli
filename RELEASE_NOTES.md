# Sesli v0.3.0

- Supabase/PostgreSQL ile kalıcı hesaplar, oturumlar, sunucular ve mesaj geçmişi. Hesaba özel ayarlar ve sunucu üyelikleri korunur.
- 6–128 karakter yeni parola, büyük/küçük harf çakışması önleme, atomik 2FA kod tüketimi ve şifrelenmiş 2FA anahtarları.
- Arkadaşlık, davet, engelleme, özel mesaj, avatar/durum, mesaj düzenleme/silme, tepkiler, dosya ve moderatör rolleri.
- Windows sistem sesi için salt okunur paylaşılan bellek, sınırlı ses kuyruğu ve x64/ARM64 paketleri.
- Android Gradle/SDK 35 derlemesi, döndürmede oturum koruma, dosya seçimi ve bağlantı hatası ekranı.
- Ses kanalı giriş/çıkış sesi, yayın ses sürgüsü, kalite/FPS seçimi ve bağlantı istatistikleri.
- Kart istemeyen Metered/Open Relay TURN entegrasyonu. Güncel kayıt paneli 500 MB ücretsiz kota sunuyor; Open Relay sayfasındaki 20 GB hesapta doğrulanmadı.

## İndirmeler

- `Sesli-Kurulum.exe`: Windows x64.
- `Sesli-Kurulum-ARM64.exe`: Windows ARM64.
- `Sesli-Linux.deb`: Debian/Ubuntu; Chromium/Chrome/Edge uygulama penceresi.
- `Sesli-Android.apk`: Android 8+; önceki v0.2 kalıcı anahtarıyla imzalı güncelleme.
- `SHA256SUMS.txt`: indirmeleri doğrulamak için SHA256 özetleri.

Windows 11 / build 20348+ ve Edge WebView2 Runtime gerekir. Kurulum Authenticode imzalı değildir; SmartScreen uyarısı görülebilir.

## Doğrulama ve sınırlar

14 test ve 9 tarayıcı testi geçti; PostgreSQL kalıcılığı, erişim sınırları, aynı 2FA kodunun eşzamanlı kullanımı ve iki sistem sesi aktarım yolu kontrol edildi. Windows x64/ARM64 ve imzalı Android paketleri derlendi.

Android WebView ekran/sistem sesi göndermez; sesli sohbet ve yayın izleme desteklenir. Android arka plan görüşmesi ve Bluetooth yönlendirmesi henüz tamamlanmadı. iOS paketi yoktur. Onaylı Drive amblemi erişim beklediğinden mevcut ikonlar korunmuştur. Gerçek ARM64, Linux ve Android cihazlarında medya doğrulaması yapılmadı.

İstemciler `https://sesli-brkcvnt.onrender.com/` adresine bağlanır. Ücretsiz TURN kotasının dolması veya sağlayıcı kesintisi kısıtlı ağlardaki görüşmeleri etkileyebilir.
