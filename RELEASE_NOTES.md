# Sesli 0.4.0

- Kullanıcının sağladığı Sesli logosu: web/favicon, Windows uygulama/kurulum/kısayol, Android uyarlanabilir simge ve Linux/Flatpak masaüstü simgesi.
- Uygulama açılışında güncelleme bildirimi ve Güncellemeleri kontrol et düğmesi.
- Windows x64/ARM64 ve Android'de doğrulanan paketi uygulama içinden indirip sistem kurulumunu başlatma. Boyut veya SHA256 uyuşmazsa kurulum yapılmaz; kullanıcı onayı gerekir.
- Linux .deb için kendi Electron çalışma ortamı ve PackageKit güncellemesi.
- CachyOS/Arch ve diğer dağıtımlar için Flatpak. Güncelleme kendi Flatpak portalıyla yapılır; ana makinede komut çalıştırma izni yoktur.
- Flatpak için kalıcı yayıncı anahtarıyla imzalanan depo ve .flatpakref kurulumu. Test anahtarı üretimde kullanılmaz.

Eski 0.3.x uygulamasını bu özelliği edinmek için bir kez yeni istemciyle değiştirmek gerekir. Hesap ve profil korunur. Android aynı kalıcı APK anahtarıyla güncellenir; Windows yayıncı sertifikasıyla imzalı değildir.

Otomatik testler ve paket derlemeleri geçti. Gerçek Android kurulum izni akışı ve CachyOS/PipeWire/Wayland cihaz testi ayrıca gerekir. Linux ve Android ekranla tüm sistem sesini göndermez. Flatpak yeni izin isteyen sürümleri yazılım merkezinden onaylatır.
