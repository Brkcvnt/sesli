# Sesli tanıtım sitesi

Adres: https://brkcvnt.github.io/sesli/

Statik site; uygulama için ek bağımlılık gerekmez. Dört tam ekran sahne yalnızca yatay gezinir. `motion.js` tekerlek için zaman bazlı lerp, klavye, oklar, fare sürükleme ve yerel dokunmatik kaydırmayı aynı konuma bağlar. `#surum` doğrudan sürümlere açılır. Hareket azaltma tercihi desteklenir; görsel dalga gerçek ses çalmaz veya mikrofon istemez.

`app.js` açılışta ve görünürken beş dakikada bir son kararlı GitHub sürümünü ve geçmişini kontrol eder. API erişilemezse `updates.json` ve `releases.json` kullanılır. `notes.js` yayın notlarını HTML çalıştırmadan kartlara böler; metin ve sayfa boyutu değişince içeriği kesmeden yeniden sayfalar. İndirmeler yalnızca resmi deponun beklenen paket URL’lerini kabul eder.

`site.yml` site değişikliklerinde, yayın olaylarında, günlük zamanlamada ve elle çalıştırıldığında GitHub Pages'e dağıtır. Mevcut uygulama sürüm iş akışı da bu klasörü yayınlar. Her iki yol `updates.json` ve aynı yayıncı anahtarıyla imzalı `flatpak/` deposunu korur. Site iş akışı mevcut uygulama paketlerini değiştirmez.

Kontroller: `node --test test/site.test.js` ve `node site/browser-check.cjs`. İkinci kontrol mevcut Playwright bağımlılığını kullanır; Chromium kurulmuş olmalıdır. Gezinme, dokunmatik kaydırma, API yedeği ve altı ekran boyutunda 24 sahne yerleşimi doğrulanır. Yerel önizleme için bu klasörü bir statik HTTP sunucusuyla açın.

Inter lisansı `OFL.txt`, Space Grotesk lisansı `SpaceGrotesk-OFL.txt` dosyasındadır. Logo ve uyumluluk açıklamaları v0.5.0 yayınıyla eşleştirilmiştir. Site dağıtımı uygulama paketlerini değiştirmez.
