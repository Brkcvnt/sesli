# CachyOS / Arch kurulumu

Sesli Flatpak, x86_64 CachyOS'ta kendi Electron çalışma ortamıyla çalışır. Wayland ve X11 desteklenir; ağ, PulseAudio/PipeWire sesi, ekran portalı ve kendi Flatpak güncelleme portalını kullanır. Ana sisteme komut çalıştırma veya tüm dosyalara erişim izni verilmez.

Eski tarayıcı başlatıcısından geçişte yeniden giriş gerekebilir. Sunucudaki hesaplar, avatarlar, sunucular ve kişisel ayarlar korunur; eski Chromium profili silinmez.

İlk kurulum için:

```sh
sudo pacman -S --needed flatpak
flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install --user ./Sesli.flatpakref
flatpak run io.github.brkcvnt.sesli
```

Yayınlanan `Sesli.flatpakref` imzalı Sesli deposunu ve yayıncı anahtarını ekler. Sonraki sürümlerde uygulama açılışında bildirim görünür; **Güncelle** kendi Flatpak güncelleme portalını çağırır ve kurulumu tamamlayınca yeni sürümü açar. Yazılım merkezi veya `flatpak update io.github.brkcvnt.sesli` de kullanılabilir. Yeni sürüm ek izin gerektirirse Flatpak uygulama içi kurulumu reddeder; o güncelleme yazılım merkezinden onaylanır.

KDE'de ekran paylaşımı için çalışan bir `xdg-desktop-portal-kde`, GNOME'da `xdg-desktop-portal-gnome`, Hyprland'da `xdg-desktop-portal-hyprland` oturumu gerekir. Dağıtımın masaüstüne uygun mevcut portalını kullan; farklı portal arka uçlarını gelişigüzel birlikte kurma. Mikrofon için PipeWire/PulseAudio aygıtı seçili olmalıdır. Linux'tan tüm sistem sesini ekranla gönderme bu sürümde desteklenmez; sesli sohbet ve yayın izleme desteklenir.

## İnceleme paketi

PR'nin `linux-flatpak` Actions çıktısı henüz üretim imzası/deposu olmayan bir inceleme paketidir. Gerçek güncelleme zincirini kullanmak için yayın öncesi kalıcı GPG anahtarı ve GitHub Pages deposu kurulmalıdır. Test anahtarı üretimde kullanılmaz.

Windows ortamında CachyOS masaüstü ve gerçek PipeWire/Wayland donanımı doğrulanamaz; CI paket derlemesini, istemci açılışını ve Flatpak güncelleme protokolünü denetler.
