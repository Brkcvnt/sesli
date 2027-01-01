# Sesli

## Uygulama sahibinin yönetim paneli

Bu kurulumun sahibinin mevcut hesabı `admin`. Sunucuda `SESLI_OWNER_ACCOUNT=admin` tanımlanır. Uygulama bu hesabın veritabanında zaten bulunduğunu doğrular ve `instance_owner` tablosuna tek sahip olarak sabitler. Sonradan aynı değişkeni başka adla değiştirmek sahipliği devretmez. Kayıt olan ilk hesap ve sunucu moderatörleri bu yetkiyi alamaz. Sahip hesabını panelden silmek veya yasaklamak mümkün değildir.

Sol paneldeki **Yetkili modu**, hesapları arama, tüm oturumları kapatma, uygulama erişimini yasaklama/açma, hesap silme, sunucu silme, kanal mesajlarını tek tek veya topluca silme ve sunucu moderasyonu sunar. Silme ve yasaklama için hedef adını yazarak onay gerekir. Hesap sunucu sahibiyse silme durur; ortak veriler korunur. Önce ilgili sunucuyu açıkça silmek gerekir.

Panel özel mesajları listelemez. Tüm isteklerde sunucuda sahiplik, oturum, Origin ve hız sınırı kontrol edilir. Panel erişiminde parola özeti, oturum anahtarı ve 2FA bilgileri döndürülmez. Yönetim işlemlerini yalnızca uygun yetkin ve gerekçen olduğunda kullan.

## 0.5.0 arayüz ve ses kontrolleri

Geliştiren: **Brkcvnt** · Tasarım: **Xantheos**. Yeni logo tüm paketlerde kullanılır; künye uygulamanın **Ayarlar → Hakkında** bölümündedir.

Kullanıcıya tıklayarak veya sağ tıklayarak profil, bahsetme, arkadaşlık ve kişisel ses menüsü açılır. Ses seviyesi %0–%200 aralığındadır; yerel susturma ve iki yönlü yerel sağırlaştırma başka katılımcıları etkilemez. Bu tercihler ve giriş/çıkış cihazları `sesli:audio:<hesap>` altında yalnızca o cihazda saklanır. Mikrofon testi hoparlöre ses vermez; kapatılınca yakalamayı bırakır. Çıkış seçimi `setSinkId` desteğine bağlıdır; Android’in görüşme içi ses çıkışı seçicisi de korunur.

Sunucu sahibi ve moderatörlerin menüsü sunucu tarafında doğrulanır; moderatör kurucuyu veya başka bir moderatörü yönetemez. Rol atama kurucuya aittir. Sunucu profili, susturma/sağırlaştırma ve yasaklar `server_profiles` / `server_bans` tablolarında o sunucuya özel saklanır. Kategori ve özel kanal ayarları kanal menüsündedir; özel kanallara yalnızca yönetim rolleri erişir. Her sunucuda herkese açık en az bir metin ve ses kanalı kalır.

Android ekran aktarımı için `io.github.webrtc-sdk:android:150.7871.10` kullanılır. Video, GPU yüzeyi ve yerel WebRTC bağlantısıyla WebView'a gelir; kare başına resim/Base64 dönüşümü yapılmaz. Aynı telefondaki bu bağlantı STUN/TURN kullanmaz; uzaktaki katılımcılara aktarım mevcut WebRTC/ICE yapılandırmasıyla yapılır. Ekran sesi 48 kHz stereo AudioPlaybackCapture ile alınır, kendi uygulama UID’si hariç tutulur. Görüntü/izin/bağlantı kapanınca yayın ve ses kaynakları bırakılır. WebRTC ve üçüncü taraf lisansları APK içinde `WEBRTC-NOTICES.md` ve webde `/licenses/WEBRTC-NOTICES.txt` dosyasındadır.

Gerçek Android entegrasyon testi: İngilizce Android 15 emülatörü açıkken `./clients/android/test.ps1`. Test normal sistem izin penceresinden geçer; ayrı test uygulamasının görüntü/sesini WebView akışında doğrular, mikrofonun aynı anda canlı kalmasını, sessiz yayını ve sistemden durdurmayı kontrol eder. Bu test fiziksel cihazın gerçek 30/60 FPS performansını veya Bluetooth aygıtlarını doğrulamaz.

MIT lisanslı Türkçe sesli sohbet uygulaması. Metin kanallarında gezerken ses ve ekran paylaşımı devam eder. Uygulama odaktayken Ctrl+M mikrofonu açar veya kapatır. Yöneticiler + ile kanal oluşturur, × ile özel kanalları siler. Eski odalar metin kanalına dönüşür.

Her hesap soldaki + ile sunucu oluşturabilir; bir hesap en fazla 100 sunucu oluşturabilir. Sunucu listesi hesaba özeldir: yalnızca sahip olunan veya davetle katılınan sunucular görünür. Davet et bağlantısı o sunucuya katılım bağlantısını kopyalar. Sunucu sahibi kanalları yönetebilir ve başlıktaki × ile sunucuyu kanallarıyla birlikte kalıcı silebilir. Genel yöneticilik başka hesapların kişisel sunucularına erişim vermez. Ortak başlangıç alanı Sesli Topluluğu silinmez; her sunucuda en az bir metin ve bir ses kanalı kalır. Sunucu değiştirirken ses ve ekran paylaşımı kapanır.

Ses kanalına tıklamak doğrudan bağlanır; katılımcılar, sessiz durumu ve yayın işareti kanal altında görünür. Gürültü engelleme, 48 kHz mono ses üzerinde cihazda RNNoise ile çalışır. Otomatik mikrofon kazancı kapalıdır; yankı engelleme açık kalır. Filtre yüklenemezse temel tarayıcı filtresine dönülür ve bu durum ayarlarda gösterilir. Klavye sesinin ne kadar azalacağı mikrofon konumuna ve donanıma bağlıdır; gerçek cihazla denenmelidir.

Hesap işlemleri yalnızca ilgili hesabın oturumlarını etkiler. Gürültü engelleme, yayın kalitesi, ekran sesi tercihi ve son sunucu hesap adına veritabanında saklanır. Kanal ve katılımcı durumu yalnızca seçili sunucudakilere, sunucu listesi yalnızca ilgili hesaba gönderilir. Yayındaki “İzlemeyi bırak” düğmesi yalnızca o izleyicide görüntü ve yayın sesini kapatır; sesli sohbet devam eder. “Ekran sesini de paylaş” seçimiyle tarayıcıdan sistem/sekme sesi istenir. Tarayıcının paylaşım penceresinde de ses açılmalıdır; ses kanalı dönmezse sessiz yayın yapıldığı belirtilir. Mikrofon ve yayın sesi ayrı iletilir. Paylaşım hataları yakalama/aktarım aşaması ve tarayıcı hata türüyle gösterilir; desteklemeyen uygulama içi tarayıcılarda masaüstü Chrome veya Edge gerekir.

Arkadaşlar bölümünde kullanıcı adıyla istek gönderilir; karşı taraf kabul edince arkadaşlık oluşur. Seçili kişisel sunucu için “Sunucuya davet et” daveti arkadaşın gelen davetlerine ekler; üyelik ancak “Katıl” ile onaylandıktan sonra oluşur. Arkadaşlıklar ve bekleyen istek/davetler veritabanında saklanır, bildirimler yalnızca ilgili hesaplara gider.

Windows Chrome bazı ses aygıtlarında sistem sesi için “Could not start audio source” hatası verebilir. Bu durumda “Sekme sesiyle tekrar dene” Chrome sekmesi yakalamayı öne çıkarır ve sistem sesi yakalamasını kapatır; sesli Chrome sekmesi seçilmelidir. “Sessiz tekrar dene” yalnızca görüntü ister. Bu düğmeler yeni bir kullanıcı tıklamasıyla paylaşım seçicisini açar; sistem sesi hatasında yayın sessizce başlatılmaz.

## Uzak dağıtım

Docker ve HTTPS kullanılır. PUBLIC_URL veya RENDER_EXTERNAL_URL sunucunun dış adresidir. Render Blueprint ücretsiz örnek ortamı tanımlar. Ücretsiz servisin geçici diskinde hesaplar ve kanallar yeniden başlatmada kaybolabilir. Kalıcı kurulum için Supabase Session pooler bağlantısı `DATABASE_URL` ortam değişkenine yazılır; değişken yoksa `DB_FILE` ile SQLite kullanılır. PostgreSQL tabloları yalnızca sunucuya açık `sesli` şemasında oluşturulur; Supabase Data API gerekmez. TLS sertifikası doğrulanır. Bu sürüm tek backend örneği için tasarlanmıştır. Yöneticiyi sunucuda doğrulanmış kullanıcı için admins tablosuna ekle. ICE_SERVERS istemciye iletilen JSON dizisidir. Bazı ağlar TURN gerektirir.

İki adımlı doğrulama anahtarları AES-256-GCM ile şifrelenir. Anahtar `SESLI_MASTER_KEY` ortam değişkeninden (base64, 32 bayt) veya veritabanının yanındaki özel `sesli.key` dosyasından alınır. Veritabanını ve anahtarı ayrı güvenli yedeklerde tutun; anahtar kaybolursa 2FA anahtarları açılamaz. Oturumlar ve kanal başına son 100 mesaj seçilen veritabanında saklanır; PostgreSQL bağlantısı veya kalıcı SQLite dosyasıyla yeniden başlatıldığında korunur. Mesaj geçmişi RAM'de ayrıca tutulmaz. Geçici Render diski kalıcı depolama sağlamaz. Ekran paylaşımı 720p/1080p ve 30/60 FPS hedefler; donanım, ağ ve istemci desteğine bağlıdır.

Yeni hesap ve parola değişikliğinde parola 6–128 karakter olmalı. Mevcut kısa parolalarla giriş korunur. Kullanıcı adları ASCII büyük/küçük harf farkıyla tekrar alınamaz. Kurtarma kodu ve parola sıfırlama özelliği yoktur; parolası unutulan hesaba erişim kurtarılamaz.

Socket olayları hesap başına hız sınırına tabidir. Bir hesap en fazla 100 sunucu oluşturabilir. Engelleme ve engeli kaldırma, arkadaşlık isteklerini iptal/red, arkadaş çıkarma ve kabul edilmiş arkadaşlar arasında özel mesajlaşma desteklenir. Özel mesajlar iki hesabın oturumlarına iletilir; son 100 mesaj saklanır. Engellenen kullanıcı özel mesaj gönderemez. Mesaj sahibi kanal mesajlarını düzenleyebilir/silebilir; sunucu yöneticisi mesaj silebilir. Sunucudaki susturma/yayın değişiklikleri yalnızca değişen kullanıcı alanlarıyla iletilir.

Ses kanalı giriş/çıkışında kısa bir bildirim sesi çalar. İzleyici yayın sesi sürgüsüyle kendi sesini ayarlar. Ping ve toplam paket kaybı göstergesi WebRTC istatistiklerinden alınır.

Profilde PNG'ye dönüştürülen küçük avatar ve çevrim içi/boşta/rahatsız etmeyin durumu kaydedilir. Sunucu sahibi üyeye moderatör rolü verebilir veya kaldırabilir; moderatör kanalları yönetir ve mesaj silebilir, sunucuyu silemez veya rol dağıtamaz. Dosyalar en fazla 2 MB'tır; PNG/JPEG görseller önizlenir, diğer dosyalar indirilir. Dosya erişimi sunucu üyeliği gerektirir; son 100 kanal mesajı sınırı dışında kalan dosyalar da silinir.

GitHub Actions üzerinde Node.js ile npm ci, npm test ve npm run test:e2e çalışır.

## Uygulamalar ve yeni sürüm

İndirilebilir paketler [son GitHub sürümünde](https://github.com/Brkcvnt/sesli/releases/latest) yayımlanır. Windows uygulaması WebView2 ve yerel WASAPI işlem döngüsü yakalama kullanır; diğer programların sesini iletirken kendi sesli görüşmesini yakalamanın dışında tutar. Her sistem sesi paylaşımında ayrıca kullanıcı onayı ister. Windows 11 veya build 20348 ve sonrası ve WebView2 Runtime gerekir; .NET çalışma ortamı pakete dahildir. Kurulum Authenticode imzalı değildir; Windows SmartScreen uyarı gösterebilir. İndirilen paketi sürümdeki SHA256SUMS.txt ile doğrulayın. Yeni Windows köprüsü PCM sesini salt okunur paylaşılan bellekle aktarır; tarayıcı kopyalamayı onaylayana kadar tampon yeniden yazılmaz. Eski istemcilerle Base64 aktarımı korunur.

Sunucu üyeleri “Sunucudan ayrıl” ile üyeliğini sonlandırabilir. Sunucu sahibi sunucusunu silebilir; ortak başlangıç alanından ayrılınmaz. Arayüz yerel Inter yazı tipini kullanır. Katılımcı değişikliklerinde arkadaş ve sunucu listeleri yeniden oluşturulmaz.

Windows derlemesi: .NET 9 SDK ile `./clients/windows/build.ps1`; ARM64 için `-Runtime win-arm64` eklenir. ARM64 paketi ayrı `Sesli-Kurulum-ARM64.exe` dosyasıdır; ARM64 donanımında ses yakalama ayrıca doğrulanmalıdır. Linux paketi: Python 3 ile `python clients/linux/build.py`. Linux istemcisi kendi Electron çalışma ortamını taşır; Debian/Ubuntu için .deb, CachyOS/Arch ve diğer dağıtımlar için Flatpak hazırlanır. Ekran yakalama masaüstü portalına bağlıdır; Linux sistem sesi gönderimi desteklenmez. Android derlemesi: JDK ve Android SDK ile `./clients/android/build.ps1`. İmza anahtarı ve parolası depoya girmez; varsayılan özel konum `%USERPROFILE%/.sesli/android-signing/` dizinidir. Anahtarın güvenli yedeğini saklayın; sonraki APK güncellemeleri aynı anahtarı gerektirir. Yeni 0.2 imzası nedeniyle eski APK önce kaldırılabilir. Android istemcisi MediaProjection ve yerel WebRTC ile ekranını 720p/1080p ve 30/60 FPS hedefiyle paylaşır. Android 10+ AudioPlaybackCapture, yakalamaya izin veren oyun/medya uygulamalarının sesini iletir; kendi görüşme sesi hariç tutulur. Android 8/9 ekranı sessiz paylaşır. Korumalı içerik ve yakalamayı kapatan uygulamalar desteklenmez. Bildirimden veya Android ekran paylaşımı göstergesinden yayın durdurulabilir. Fiziksel cihazda gerçek FPS ve Bluetooth ayrıca kontrol edilmelidir.

`main` dalındaki testler geçince GitHub Actions Windows ve Linux paketlerini derler, imzalı Android paketini doğrular ve paket sürümü için GitHub Release oluşturur. Paketler `https://sesli-brkcvnt.onrender.com/` servisine bağlanır. Sürümün cihaz üzerinde ses paylaşımı, Linux ve Android kontrolleri ayrıca yapılmalıdır.

## Supabase ve TURN ortamı

Turnix için `TURNIX_API_TOKEN` proje anahtarını yalnızca sunucuda tanımlayın. Uygulama oturum açan hesaplar için bir saatlik TURN kimliği alır, en fazla beş dakika önbellekler ve süresi dolmuş yanıtları reddeder. Bu değişken diğer ICE sağlayıcılarından önce kullanılır. [Güncel ücretsiz plan](https://turnix.io/) aylık 10 GB ve kart gerektirmediğini belirtir; gerçek hesap kotasını panelde doğrulayın. Ücretsiz planlar sağlayıcı tarafından değiştirilebilir.

Node.js 22.9+ ile `.env.example` dosyasını yalnızca yerel `.env` dosyasına kopyalayın; gerçek parolaları GitHub’a eklemeyin. `npm start` bu dosyayı okur. Render’da aynı değerler servisin Environment alanına yazılır. Supabase Session pooler (5432) URI’sindeki parola URL kodlanmalı; `SESLI_MASTER_KEY` her dağıtımda aynı 32 baytlık base64 anahtar olmalıdır. Mevcut şifreli SQLite verilerini taşırken aynı anahtarı koruyun. Veritabanının anahtarı depolaması kendi kendini şifreleme sayılmaz; anahtar ayrıca güvenli yedeklenmelidir.

Metered/Open Relay için `METERED_TURN_HOST` (`uygulama.metered.live`) ve `METERED_TURN_API_KEY` birlikte sunucuda tanımlanır. Uygulama yalnızca oturum açmış hesaplara TURN bağlantı bilgilerini verir; ana API anahtarı tarayıcıya gönderilmez. Aralık 2026 kayıt panelindeki ücretsiz plan 500 MB sunar; Open Relay sayfasındaki 20 GB ifadesi hesapta doğrulanmadı. Kart veya ücretli plan etkinleştirilmez. Alternatif olarak `ICE_SERVERS` sabit ICE listesi kullanılabilir. TURN tanımlanmamışsa yalnızca STUN kullanılır ve kısıtlı ağlarda bağlantı garanti edilmez. Ücretsiz kota dolduğunda TURN üzerinden görüşme etkilenebilir; ücretli plana geçiş yapılmaz.

Supabase bağlantısında sağlayıcının [resmî CA sertifikasını](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) Render Secret File olarak `supabase-ca.crt` adıyla kaydedip `NODE_EXTRA_CA_CERTS=/etc/secrets/supabase-ca.crt` tanımlayın. Sertifika ve sunucu adı doğrulaması açık kalır.

Android artık Gradle 8.13 / AGP 8.13.2 / JDK 17 ve SDK 35 ile derlenir. `clients/android/build.ps1` kalıcı özel imza anahtarıyla release APK üretir ve doğrular. CI debug APK’yi ayrıca kaynaklardan derler. PostgreSQL entegrasyon testi için yalnızca ayrı test veritabanının URL’sini `TEST_DATABASE_URL` olarak tanımlayın; test hesapları oluşturulup silinir.

Android görüşme sırasında mikrofon foreground hizmeti ve bildirim kullanır. Ses ve yayın ayarlarındaki Ses çıkışını seç düğmesi Android 12+ iletişim aygıtlarını listeler; Bluetooth izni yalnızca bu seçimde istenir. Gerçek cihazda arka plan ve Bluetooth testi gerekir. Windows donanım kontrolü için Sesli.exe --media-self-test çalıştırılır; bir saniye mikrofon ve üç saniye sistem sesi okunur, ses saklanmaz. Sistem sesi ölçümünde başka uygulamada ses çalmalıdır.


## Uygulama içi güncellemeler

Yeni istemci açılışta kararlı sürümü kontrol eder; soldaki Güncellemeleri kontrol et düğmesi manuel kontrol sağlar. Web arayüzü sunucudan güncellenir. Eski 0.3.x istemcisini bu özelliği edinmek için bir kez yeni istemciyle değiştirmek gerekir.

/api/updates yalnızca Brkcvnt/sesli deposunun kararlı GitHub Release sürümünü, beklenen paket adlarını, doğrulanabilir SHA256 özetini ve boyutunu verir. Sonuç on dakika, hatalar bir dakika önbelleklenir. Parola veya API anahtarı istemciye verilmez. Windows ve Android istemcileri paketi indirir, boyut ve SHA256 kontrolünden sonra normal sistem kurulum ekranını açar. Kullanıcı onayı olmadan kurulum yapılmaz; hesap ve profil silinmez. Android ilk güncellemede Sesli için uygulama yükleme izni ister. Aynı kalıcı APK imza anahtarı korunmalıdır. Windows kurulumu yayıncı sertifikasıyla imzalı değildir; sistem uyarısı atlanmaz.

Linux .deb istemcisi doğrulanan paketi PackageKit'e verir; sistem kurulum onayı gerekebilir. Flatpak, ana makinede komut çalıştırmadan kendi UpdateMonitor portalı üzerinden güncellenir. CachyOS yönergeleri clients/linux/CACHYOS.md dosyasındadır.

Yayın öncesi: kalıcı GPG imza anahtarı FLATPAK_GPG_PRIVATE_KEY (ASCII armor) ve tam parmak izi FLATPAK_GPG_KEY_ID olarak Actions secrets içine kaydedilmeli; GitHub Pages kaynağı GitHub Actions olmalıdır. Yayın iş akışı imzalı Flatpak deposunu https://brkcvnt.github.io/sesli/flatpak adresine koyar, yayıncı anahtarını içeren Sesli.flatpakref ve aynı anahtarı içeren bundle üretir. Anahtar yoksa yayın durur. PR derlemeleri özel üretim anahtarı kullanmaz; geçici anahtarla imzalama/okuma ve sahte D-Bus servisiyle portal durumları test edilir.
