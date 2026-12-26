# Sesli 0.5.7

- Mevcut renk paleti ve tema değişkenleri korunarak masaüstü yerleşimi, kanal üst çubuğu ve katılımcı satırları düzenlendi.
- Ekran paylaşımına geniş odak sahnesi, katılımcı şeridi ve mikrofon/kulaklık/ayrılma kontrolleri eklendi; sohbet ile sahne arasında geçiş yapılabilir.
- Mobilde ses görüşmesi sırasında başparmak dostu alt kontrol çekmecesi ve açılır mesaj araması sunulur.
- Kişi menüsü ekranı karartmadan satır yanında açılır; %0–%200 ses ayarı ve Mesaj/Sustur/Sağırlaştır/Diğer aksiyonları korunur.
- Ayarlar Ses, Ekran Paylaşımı, Bildirimler/Profil, Güvenlik ve Güncellemeler sekmelerine ayrıldı. Sekmeler klavyeyle kullanılabilir.
- Tek seferlik 2FA kurtarma kodları 2×4 ızgarada gösterilir; tümü tek düğmeyle kopyalanabilir.
- Mesaj yükleme iskeleti, yeniden bağlanma şeridi, konuşma halkası ve azaltılmış hareket tercihine uyan mikro animasyonlar eklendi.
- Parola alt sınırı, güvenlik kontrolleri, API/Socket.IO sözleşmeleri ve mevcut şeffaf logolar korundu. Yeni bağımlılık veya ücretli hizmet eklenmedi.

Doğrulama: PostgreSQL dâhil 45 birim/entegrasyon testi ve 33 Playwright testi geçti; atlanan test yok. 320–1440 px genişliklerde taşma, yayın sahnesi, profil menüsü, kurtarma kodu kopyalama ve ses kontrol etkileşimleri kontrol edildi. Fiziksel cihaz, gerçek Bluetooth ve mağaza dağıtımı bu sürümde yeniden test edilmedi. Windows paketleri Authenticode imzalı değildir; güncellemeler Ed25519, APK kalıcı Android anahtarı ve Flatpak deposu mevcut GPG anahtarıyla doğrulanır.

## 0.5.6

- Logonun yuvarlak şekli dışında kalan siyah dolgu kaldırıldı; mevcut şeffaf logo bütün platformların ortak kaynağı yapıldı.
- Windows uygulama/kurucu ICO dosyası 16, 24, 32, 48, 64, 128 ve 256 piksel boyutlarında şeffaf köşelerle yenilendi.
- Web, GitHub sitesi, Linux/Flatpak, Android yoğunlukları/adaptif ikon ve doküman kopyaları aynı kaynaktan yeniden üretildi.
- Tarayıcının eski ikonları kullanmasını önlemek için logo ve favicon adresleri yenilendi.
- İkon üretimi şeffaf olmayan kaynak köşelerini reddeder; PNG/ICO köşelerini ve platform kopyalarını doğrulayan regresyon testi eklendi.

Kurulu uygulamalar yeni paket kurulduktan sonra yeni ikonu kullanır. Windows sabitlenmiş kısayol simgesini önbellekten gösterirse uygulamayı kapatıp yeniden açmak veya kısayolu yeniden sabitlemek gerekebilir. Önceki özellikler ve güvenlik kontrolleri korunur.

## 0.5.5

- Ses ayarlarına atanabilir Bas-Konuş eklendi. Ctrl+M ve manuel mikrofon kapatma önceliği korunur; Bas-Konuş yalnızca uygulama odaktayken çalışır.
- Mevcut hesaba özel %0–%200 GainNode kişi ses ayarları korundu. Varsayılan ekran yayını 720p/30 FPS ve kişi başına 1,8 Mbps sınırıyla başlar; 1080p/60 FPS isteğe bağlıdır.
- Yeni istemciler izlemeyi bıraktığında video gönderimi duraklatılır; yeniden izlemeye başlayınca sürer. Eski istemciler izleyici durumu bildirmediğinden onlara gönderim korunur.
- Mesajlara güvenli alıntılı yanıt, kanal okunmamış/bahsetme rozetleri, kullanıcı izinli tarayıcı bildirimleri ve kanal/DM içinde mevcut mesajlarda arama eklendi.
- Yeniden bağlanınca aktif kanal ve açık özel konuşma kaçan mesajlarla eşitlenir; yinelenen mesajlar ve eski konuşma yanıtı yarışları önlenir.
- 2FA etkinleştirmede bir kez gösterilen sekiz tek kullanımlık yedek kurtarma kodu eklendi. Kodlar ayrı tuzlu SHA-256 özetleriyle saklanır, atomik tüketilir ve mevcut hesap deneme bütçesini kullanır. Önceden 2FA açık olan hesaplar kod almak için 2FA’yı kapatıp yeniden açabilir.
- Avatarlar istemcide 128×128 WebP olarak hazırlanır (desteklenmezse PNG); sunucuda sharp ile doğrulanıp yeniden kodlanır, meta verileri temizlenir. Görsel/kota/işleme sınırları korunur.
- WebRTC, Bas-Konuş, video bütçesi, mesaj görünümü, DM ve bildirim akışları sıfır bundler yapısında küçük ES modüllerine ayrıldı.
- Parola alt sınırı 6, Ed25519 güncelleme imzaları, hesap kilit bütçesi, yükleme kotaları, signal doğrulaması ve gizli veri yazmayan logger korundu. Ücretli servis veya yeni çalışma zamanı bağımlılığı eklenmedi.

Doğrulama: ayrı ve geçici PostgreSQL 17.12 ortamında 44 birim/entegrasyon testi geçti; atlanan test yok. 30 Playwright testi ve JSDoc tip kontrolü geçti. Yerel PostgreSQL testini tekrarlamak için `scripts/test-postgres.ps1 -All` kullanılabilir. Gerçek FPS cihaz/ağa bağlıdır; bu sürüm için fiziksel telefon, Bluetooth ve gerçek donanım ölçümleri yeniden yapılmadı. Windows paketleri Authenticode imzalı değildir; güncelleme paketleri Ed25519, APK kalıcı Android anahtarı, Flatpak deposu mevcut GPG anahtarıyla korunur.

## 0.5.4

- Profil düzenleyicisi canlı avatar önizlemesi, durum gösterimi, dosya doğrulaması ve mobil uyumla yenilendi.
- Sol sunucu şeridindeki düğmeler ve SVG ikonlar hizalandı; dar ekran kesilmeleri giderildi.
- Sunucu, mesaj ve ses olayları ayrı modüllere taşındı; yetki ve hız kontrolleri korundu.
- Hassas veri yazmayan JSON hata logları, ortak sözleşme fikstürleri ve JSDoc tip kontrolü eklendi.
- Kanal belleği yalnızca başarılı veritabanı işlemi sonrasında yenilenir; kota ve ek indirme sorguları sadeleştirildi.
- Parola alt sınırı ve mevcut API/veritabanı sözleşmeleri korundu.

## 0.5.3 düzeltmeleri

- SDP hız sınırı oda ve yetki doğrulamasından sonra uygulanır; bağlantıya özel bütçe korunur.
- Dolu günlük dosya kotası görsel çözümlemeden önce reddedilir; görsel işlem yoğunluğu 503 ve Retry-After döndürür.
- Windows güncelleyicisi Ed25519 imzasının Base64 biçimini de doğrular.
- Parola alt sınırı değiştirilmedi.

## 0.5.2 güvenlik iyileştirmeleri

- Parola alt sınırı korunarak hesap bazlı kalıcı giriş/2FA bekleme bütçesi ve atomik 2FA etkinleştirme eklendi.
- Sinyallerde katı alan/boyut doğrulaması, düşük hız bütçesi ve sunucunun yetkili susturma durumunun aktarılması eklendi. Mesh yapısındaki medya denetimi sınırları docs/GUVENLIK.md dosyasında açıklanır.
- Eklerde günlük/hesap/sunucu/genel depolama kotaları ve sınırlı PNG/JPEG yeniden kodlama ile EXIF temizliği eklendi.
- Davetlerde kullanıcı adı normalizasyonu, engel/yasak kontrolü ve daha hafif çevrim içi durum bildirimleri eklendi.
- Windows ve Linux DEB güncellemeleri sabit Ed25519 anahtarına bağlı paket imzalarıyla doğrulanır; APK ve Flatpak'ın mevcut imzaları korunur. Yeni özel anahtar kaynak koduna eklenmez. Eski istemciler bu korumayı edinmek için önce 0.5.2'ye yükseltilmelidir.

## 0.5.1 düzeltmeleri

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
