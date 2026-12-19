# Sesli

MIT lisanslı Türkçe sesli sohbet uygulaması. Metin kanallarında gezerken ses ve ekran paylaşımı devam eder. Uygulama odaktayken Ctrl+M mikrofonu açar veya kapatır. Yöneticiler + ile kanal oluşturur, × ile özel kanalları siler. Eski odalar metin kanalına dönüşür.

Her hesap soldaki + ile sunucu oluşturabilir; sunucu sayısına uygulama sınırı konmaz. Sunucu listesi hesaba özeldir: yalnızca sahip olunan veya davetle katılınan sunucular görünür. Davet et bağlantısı o sunucuya katılım bağlantısını kopyalar. Sunucu sahibi kanalları yönetebilir ve başlıktaki × ile sunucuyu kanallarıyla birlikte kalıcı silebilir. Genel yöneticilik başka hesapların kişisel sunucularına erişim vermez. Ortak başlangıç alanı Sesli Topluluğu silinmez; her sunucuda en az bir metin ve bir ses kanalı kalır. Sunucu değiştirirken ses ve ekran paylaşımı kapanır.

Ses kanalına tıklamak doğrudan bağlanır; katılımcılar, sessiz durumu ve yayın işareti kanal altında görünür. Gürültü engelleme, 48 kHz mono ses üzerinde cihazda RNNoise ile çalışır. Otomatik mikrofon kazancı kapalıdır; yankı engelleme açık kalır. Filtre yüklenemezse temel tarayıcı filtresine dönülür ve bu durum ayarlarda gösterilir. Klavye sesinin ne kadar azalacağı mikrofon konumuna ve donanıma bağlıdır; gerçek cihazla denenmelidir.

Hesap işlemleri yalnızca ilgili hesabın oturumlarını etkiler. Gürültü engelleme, yayın kalitesi, ekran sesi tercihi ve son sunucu hesap adına veritabanında saklanır. Kanal ve katılımcı durumu yalnızca seçili sunucudakilere, sunucu listesi yalnızca ilgili hesaba gönderilir. Yayındaki “İzlemeyi bırak” düğmesi yalnızca o izleyicide görüntü ve yayın sesini kapatır; sesli sohbet devam eder. “Ekran sesini de paylaş” seçimiyle tarayıcıdan sistem/sekme sesi istenir. Tarayıcının paylaşım penceresinde de ses açılmalıdır; ses kanalı dönmezse sessiz yayın yapıldığı belirtilir. Mikrofon ve yayın sesi ayrı iletilir. Paylaşım hataları yakalama/aktarım aşaması ve tarayıcı hata türüyle gösterilir; desteklemeyen uygulama içi tarayıcılarda masaüstü Chrome veya Edge gerekir.

Arkadaşlar bölümünde kullanıcı adıyla istek gönderilir; karşı taraf kabul edince arkadaşlık oluşur. Seçili kişisel sunucu için “Sunucuya davet et” daveti arkadaşın gelen davetlerine ekler; üyelik ancak “Katıl” ile onaylandıktan sonra oluşur. Arkadaşlıklar ve bekleyen istek/davetler veritabanında saklanır, bildirimler yalnızca ilgili hesaplara gider.

Windows Chrome bazı ses aygıtlarında sistem sesi için “Could not start audio source” hatası verebilir. Bu durumda “Sekme sesiyle tekrar dene” Chrome sekmesi yakalamayı öne çıkarır ve sistem sesi yakalamasını kapatır; sesli Chrome sekmesi seçilmelidir. “Sessiz tekrar dene” yalnızca görüntü ister. Bu düğmeler yeni bir kullanıcı tıklamasıyla paylaşım seçicisini açar; sistem sesi hatasında yayın sessizce başlatılmaz.

## Uzak dağıtım

Docker ve HTTPS kullanılır. PUBLIC_URL veya RENDER_EXTERNAL_URL sunucunun dış adresidir. Render Blueprint ücretsiz örnek ortamı tanımlar. Ücretsiz servisin geçici diskinde hesaplar ve kanallar yeniden başlatmada kaybolabilir. Kalıcı kurulumda DB_FILE kalıcı bir SQLite dosyasını göstermeli. Yöneticiyi sunucuda doğrulanmış kullanıcı için admins tablosuna ekle. ICE_SERVERS istemciye iletilen JSON dizisidir. Bazı ağlar TURN gerektirir.

İki adımlı doğrulama anahtarları veritabanında açık saklanır. Oturumlar ve son 100 mesaj bellektedir. Ekran paylaşımı 720p veya 1080p ve 60 FPS hedefler. Donanım, ağ ve istemci desteğine bağlıdır.

Parola boş olamaz ve en fazla 128 karakter olabilir. Kurtarma kodu ve parola sıfırlama özelliği yoktur; parolası unutulan hesaba erişim kurtarılamaz.

GitHub Actions üzerinde Node.js ile npm ci, npm test ve npm run test:e2e çalışır.

## Uygulamalar ve yeni sürüm

İndirilebilir paketler [son GitHub sürümünde](https://github.com/Brkcvnt/sesli/releases/latest) yayımlanır. Windows uygulaması WebView2 ve yerel WASAPI işlem döngüsü yakalama kullanır; diğer programların sesini iletirken kendi sesli görüşmesini yakalamanın dışında tutar. Her sistem sesi paylaşımında ayrıca kullanıcı onayı ister. Windows 11 veya build 20348 ve sonrası ve WebView2 Runtime gerekir; .NET çalışma ortamı pakete dahildir. Kurulum Authenticode imzalı değildir.

Sunucu üyeleri “Sunucudan ayrıl” ile üyeliğini sonlandırabilir. Sunucu sahibi sunucusunu silebilir; ortak başlangıç alanından ayrılınmaz. Arayüz yerel Inter yazı tipini kullanır. Katılımcı değişikliklerinde arkadaş ve sunucu listeleri yeniden oluşturulmaz.

Windows derlemesi: .NET 9 SDK ile `./clients/windows/build.ps1`. Linux paketi: Python 3 ile `python clients/linux/build.py`. Linux paketi Chromium tabanlı tarayıcıda uygulama penceresi açar; sistem sesi desteği tarayıcıya ve masaüstü portalına bağlıdır. Android derlemesi: JDK ve Android SDK ile `./clients/android/build.ps1`. İmza anahtarı ve parolası depoya girmez; varsayılan özel konum `%USERPROFILE%/.sesli/android-signing/` dizinidir. Anahtarın güvenli yedeğini saklayın; sonraki APK güncellemeleri aynı anahtarı gerektirir. Yeni 0.2 imzası nedeniyle eski APK önce kaldırılabilir. Android WebView ekran/sistem sesi göndermez; sesli sohbet ve yayın izleme desteklenir.

`main` dalındaki testler geçince GitHub Actions Windows ve Linux paketlerini derler, imzalı Android paketini doğrular ve paket sürümü için GitHub Release oluşturur. Paketler `https://sesli-brkcvnt.onrender.com/` servisine bağlanır. Sürümün cihaz üzerinde ses paylaşımı, Linux ve Android kontrolleri ayrıca yapılmalıdır.
