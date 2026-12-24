# Sesli tanıtım sitesi

Adres: https://brkcvnt.github.io/sesli/

Statik site; derleme veya ek bağımlılık gerekmez. `app.js` açılışta ve sayfa görünürken beş dakikada bir son kararlı GitHub sürümünü kontrol eder. API erişilemezse aynı dağıtımdaki `updates.json` kullanılır. Sürüm notları güvenli biçimde düz metin olarak gösterilir. Arayüz görseli temsili HTML çizimidir.

`site.yml` site değişikliklerinde, yayın olaylarında, günlük zamanlamada ve elle çalıştırıldığında GitHub Pages'e dağıtır. Mevcut uygulama sürüm iş akışı da bu klasörü yayınlar. Her iki yol `updates.json` ve aynı yayıncı anahtarıyla imzalı `flatpak/` deposunu korur. Site iş akışı mevcut uygulama paketlerini değiştirmez.

Kontrol: `node --test test/site.test.js`. Yerel önizleme: bu klasörü herhangi bir statik HTTP sunucusuyla açın. Yazı tipi Inter, lisansı OFL.txt dosyasındadır.
