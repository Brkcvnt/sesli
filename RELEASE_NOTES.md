# Sesli 0.5.8

- Windows uygulaması ekran ve pencere paylaşımında Windows Graphics Capture kullanır. Tarayıcı ekran yakalaması başlatılmaz; Chrome/Edge paylaşım çubuğu çıkmaz. Windows'un yerel yakalama çerçevesi korunur.
- Yerel kaynak seçimi, 720p/1080p ve 30/60 FPS seçenekleri desteklenir. Kareler Base64/JPEG yerine sınırlı, salt okunur paylaşımlı bellekten iletilir.
- Pencere sesi seçilen uygulamanın işlem ağacına bağlıdır. Tüm ekran sesinde Sesli'nin kendi işlem ağacı dışlanır. Pencere kapanınca veya görüşmeden ayrılınca görüntü ve ses kaynakları kapatılır.
- Yayına yalnızca “Yayını izle” ile girilir. Ses paylaşımı seçeneği ekran paylaşım penceresinde bulunur; desteklenmeyen kaynakta tüm bilgisayar sesine geçilmez.
- Windows simgesi gömülü şeffaf kaynaktan yüklenir. Kurulumda gizlilik metni okunabilir ve otomatik güncelleme kontrolü tercihi saklanır; elle güncelleme kullanılmaya devam eder.

Doğrulama: PostgreSQL dahil 46 test ve 43 Playwright testi. Yerel Windows testinde 30 FPS hedefinde 59, 60 FPS hedefinde 108 kare / 2 saniye yakalandı; RGBA renkleri doğrulandı. Kaynak işlem sesi alınırken Sesli dışlanan yakalamada test tonu sıfır ölçüldü. Gerçek FPS donanıma ve kaynağa bağlıdır. Birden çok penceresi olan uygulamalarda ses işlem ağacı düzeyinde ayrılır.

Windows x64 ve ARM64 paketleri Ed25519 güncelleme imzalarıyla doğrulanır; Authenticode imzası yoktur. APK ve Flatpak mevcut kalıcı imza anahtarlarıyla yayınlanır. Ücretli hizmet eklenmedi; parola alt sınırı ve mevcut API/Socket.IO sözleşmeleri korunur.

[Gizlilik politikası](https://brkcvnt.github.io/sesli/gizlilik.html) · [Code signing policy](https://brkcvnt.github.io/sesli/code-signing.html)
