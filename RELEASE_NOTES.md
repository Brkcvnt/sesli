# Sesli 0.5.9

- Windows yerel ekran paylaşımında WebView2 tamponuna yanlış iş parçacığından erişilmesi düzeltildi. Tampon adresi ve boyutu ana arayüz iş parçacığında alınır; yakalama işçisi yalnızca kilit altında tutulan eşlenmiş belleğe yazar.
- Windows yakalama hataları genel ekran kayıt izni uyarısıyla gizlenmez; yerel hata ve hata kodu gösterilir. Hata sonrası kaynak seçip yeniden paylaşma korunur.
- Gerçek WebView2 denetimi, salt okunur paylaşımlı tampon ve Windows Graphics Capture yolunu birlikte sınayan donanım öz denetimi eklendi. Önce hata tekrarlandı, düzeltmeden sonra aynı test geçti.
- Ekran/pencere sesi, Sesli işlem ağacının sistem sesinden dışlanması, 720p/1080p ve 30/60 FPS seçenekleri korunur. Tarayıcının ekran paylaşımı yolu başlatılmaz; Windows yakalama çerçevesi korunur.

Bu düzeltme için Windows uygulamasını v0.5.9'a güncellemek gerekir. Web sayfasını yenilemek tek başına eski Windows ikilisini değiştirmez.

Windows x64 ve ARM64 güncellemeleri mevcut Ed25519 anahtarıyla doğrulanır. Authenticode imzası yoktur. Parola alt sınırı, mevcut güvenlik kontrolleri ve API/Socket.IO sözleşmeleri değiştirilmedi.
