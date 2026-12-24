# Sesli 0.5.1

- Android ekran izninden dönüldüğünde güncelleyicinin yanlışlıkla açılması düzeltildi. Ekran yakalama ve kurulum izinleri ayrıdır; güncelleyici yalnızca etkin bir kurulum işleminin sonucunu işler.
- Android’de Hoparlör / ses çıkışı düğmesi ana ses paneline taşındı. Hoparlör ve ahize seçimi Bluetooth iznine bağlı değildir; Bluetooth için gerektiğinde ayrıca izin istenir.
- Alt profil kartı Rahatsız etmeyin / Boşta durumunu hem yazıda hem durum renginde gösterir. Android ekran akışında eksik çözünürlük bilgisi artık undefined olarak görünmez.
- Önceki web güncellemeleri dahildir: sekmeli küçük ayarlar penceresi, dışarı tıklayınca kapanan kullanıcı menüsü, yenilenen profil kartı, oranı korunarak kırpılan avatar, açılır emoji tepkileri ve kısa giriş/çıkış bildirimleri.

Android 15 emülatöründe gerçek ekran izni, 30/60 FPS ayarı, yayın sesi, mikrofon, sessiz paylaşım ve sistemden durdurma yeniden doğrulandı. Fiziksel telefon ve Bluetooth yönlendirmesi ayrıca kontrol gerektirir.

## 0.5.0 özellikleri

- Yeni amblem tüm web, Windows, Linux, Flatpak ve Android ikonlarına uygulandı. Hakkında ve indirme sayfasında **Geliştiren: Brkcvnt · Tasarım: Xantheos** künyesi yer alır.
- Antrasit yüzeyler, sade pembe vurgu, düzenli boşluklar, okunabilir alanlar ve hareket azaltma desteğiyle koyu arayüz yenilendi.
- Kullanıcıya tıklama/sağ tık menüsünde profil, bahsetme, arkadaşlık, özel mesaj, engelleme ve kalıcı kişisel %0–%200 ses ayarı. Özel mesaj için kabul edilmiş arkadaşlık gerekir. Yerel sağırlaştırma yalnızca o kişiyle sesini iki yönde kapatır.
- Sunucu sahibi ve uygun moderasyon rolleri için rol yönetimi, başka ses odasına taşıma, sunucuda susturma/sağırlaştırma, sunucuya özel görünen ad/avatar, atma ve yasaklama. Yetki ve rol hiyerarşisi sunucuda doğrulanır; yasaklı hesap davetle geri giremez. Yönetim panelinden yasak kaldırılabilir.
- Ses ayarlarında mikrofon ve desteklenen ortamlarda çıkış cihazı seçimi, giriş/çıkış kazancı ve mikrofon seviye testi. Tercihler hesap ve cihaz bazında saklanır; cihaz değişimleri izlenir. Test kapatılınca mikrofon bırakılır.
- Kalıcı açılır/kapanır kategoriler, kilitli yönetim kanalları ve gerçek ses seviyesine bağlı konuşma göstergesi. Özel kanalların mesaj ve dosya erişimi de sunucuda denetlenir.
- Android ekran yakalama artık MediaProjection izni ve bildirimli foreground hizmeti kullanır. Yerel WebRTC görüntüyü WebView'a aktarır; yayın mevcut P2P bağlantılarıyla izleyicilere iletilir. **720p/1080p ve 30/60 FPS** seçilebilir. Ekran sesi Android 10+ AudioPlaybackCapture ile, yakalamaya izin veren oyun/medya uygulamalarından alınır; Sesli'nin kendi görüşme sesi hariç tutulur.

Android 15 emülatöründe gerçek ekran izni, arka planda görüntü aktarımı, başka uygulama sesi, eşzamanlı mikrofon, 30/60 FPS ayarı, sessiz yayın ve sistemden durdurma doğrulandı. Tarayıcı testleri gerçek WebRTC aktarmasını, ses kazancını, kişisel tercihleri ve mobil yerleşimi kapsar; sunucu testleri yetki atlatma, özel kanal ve sunucu izolasyonunu denetler.

Gerçek FPS cihaz ve ağ kapasitesine bağlıdır. Android 8/9 ekranı sessiz paylaşır; korumalı içerik ve sesi yakalamaya izin vermeyen uygulamalar desteklenmez. Fiziksel telefon/Bluetooth ve farklı ağlarda ayrıca kontrol gerekir. Linux sistem sesi gönderimi bu sürümün kapsamına dahil değildir. Windows kurucusu Authenticode imzalı değildir; APK kalıcı anahtarla, Flatpak deposu mevcut GPG anahtarıyla imzalanır. Paket özetleri SHA256SUMS.txt dosyasındadır.
