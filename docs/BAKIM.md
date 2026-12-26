# Bakım kontrolleri

- `npm run typecheck`: seçili kritik JavaScript modüllerinde JSDoc ve `@ts-check`; çıktı üretmez. TypeScript ve tip paketleri yalnızca geliştirme bağımlılığıdır, üretim imajına kurulmaz.
- `npm test`: protokol fikstürü, hata loglarında gizlilik, SDP çift bütçesi, başarısız COMMIT ve kanal belleği dahil birim/entegrasyon testleri. `TEST_DATABASE_URL` varsa PostgreSQL testleri de çalışır. Canlı veritabanını test hedefi yapma.
- `npm run test:e2e`: mevcut web/Android köprüsü, hesap, yetki, ses ve ekran paylaşımı testleri. Geçici test sunucusu test sonunda kapanır.

`server.js` kurulum, şema uyumluluğu, ortak yetki/durum yardımcıları, modül bağlantıları ve yaşam döngüsünü tutar. `servers.js`, `messages.js`, `voice.js` mevcut olay adlarını ve yanıt biçimlerini korur. Kayıt akışı servers.js, kişisel ayarlar profiles.js içindedir. Dosya HTTP rotaları `uploads.js` içindedir. Dockerfile tüm çalışma zamanı modüllerini içerir.

`rooms.js` bütün çalışma zamanı kanal yazılarını sıralar. SQL işi ve yeni listenin okunması aynı işlemde gerçekleşir; bellek ancak COMMIT başarılı olduktan sonra yenilenir. Mevcut nesne referansları ve sıralama korunur; iş callback'i yalnızca veritabanını değiştirmelidir. Başlangıç şema göçleri dinleme başlamadan çalışır. Bu model tek uygulama süreci içindir; birden fazla uygulama kopyası açılmadan önce önbellek geçersizleştirme gerekir.

`logger.js` stderr'e tek satır JSON yazar. Bağlam ve hata kodu izin listelerinden seçilir; ham `message`, `stack`, `cause`, SQL, URL, istek veya kullanıcı nesnesi yazılmaz. Tanınmayan hatalar `UNKNOWN` olur. Profil/moderasyon hataları ortak `limits.js` olay yakalayıcısında loglanır. İstemciye dönen Türkçe hata metinleri korunur.

`contracts/fixtures.json` güncelleme, SDP/ICE ve temel mesaj örneklerini içerir. Güncelleme paketleri kasıtlı olarak üç test baytını temsil eder, kurulabilir uygulama değildir. Linux indirme testi fikstürü gerçekten tüketir; Windows/Android alan adları kaynak tüketicileriyle karşılaştırılır. Bu kontrol fiziksel cihaz veya native çalışma zamanı testinin yerine geçmez; medya ve mesajlaşma native kabukların ortak web istemcisinde çalışır.

Kota hesaplaması aynı sınırlarla tek toplama sorgusuna indirildi; günlük kota rezervasyonu ve işlem kilitleri korunur. Ek indirme sorgusu içerik ve kanal gizliliğini birlikte getirir.
