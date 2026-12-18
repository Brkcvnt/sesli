# Sesli

MIT lisanslı Türkçe sesli sohbet uygulaması. Metin kanallarında gezerken ses ve ekran paylaşımı devam eder. Uygulama odaktayken Ctrl+M mikrofonu açar veya kapatır. Yöneticiler + ile kanal oluşturur, × ile özel kanalları siler. Eski odalar metin kanalına dönüşür.

## Uzak dağıtım

Docker ve HTTPS kullanılır. PUBLIC_URL veya RENDER_EXTERNAL_URL sunucunun dış adresidir. Render Blueprint ücretsiz örnek ortamı tanımlar. Ücretsiz servisin geçici diskinde hesaplar ve kanallar yeniden başlatmada kaybolabilir. Kalıcı kurulumda DB_FILE kalıcı bir SQLite dosyasını göstermeli. Yöneticiyi sunucuda doğrulanmış kullanıcı için admins tablosuna ekle. ICE_SERVERS istemciye iletilen JSON dizisidir. Bazı ağlar TURN gerektirir.

İki adımlı doğrulama anahtarları veritabanında açık saklanır. Oturumlar ve son 100 mesaj bellektedir. Ekran paylaşımı 720p veya 1080p ve 60 FPS hedefler. Donanım, ağ ve istemci desteğine bağlıdır.

GitHub Actions üzerinde Node.js ile npm ci, npm test ve npm run test:e2e çalışır.
