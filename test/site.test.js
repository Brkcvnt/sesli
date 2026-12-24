import test from "node:test";
import assert from "node:assert/strict";
import { releaseAssets } from "../site/releases.js";
import { noteSections } from "../site/notes.js";

test("Release cards preserve source text without raw Markdown or HTML execution", () => {
  assert.deepEqual(
    noteSections(
      "# Sesli 0.5.0\n\n- **Yeni logo** ve `sesli` arayüzü.\n- Android ekran paylaşımı.\n\nUyumluluk notları.",
    ),
    [
      { label: "Yenilik", text: "Yeni logo ve sesli arayüzü." },
      { label: "Yenilik", text: "Android ekran paylaşımı." },
      { label: "Yayın notu", text: "Uyumluluk notları." },
    ],
  );
  assert.equal(
    noteSections("<img src=x onerror=alert(1)>")[0].text,
    "<img src=x onerror=alert(1)>",
  );
  assert.equal(noteSections(null).length, 1);
  assert.equal(
    noteSections("# Başlık")[0].text,
    "Bu sürüm için yayın notu eklenmemiş.",
  );
  assert.equal(
    noteSections("# Başlık\nÖnemli açıklama.")[0].text,
    "Önemli açıklama.",
  );
});

test("Site accepts only stable releases and official package URLs", () => {
  const asset = {
    name: "Sesli-Android.apk",
    size: 100,
    browser_download_url:
      "https://github.com/Brkcvnt/sesli/releases/download/v0.4.1/Sesli-Android.apk",
  };
  const release = { tag_name: "v0.4.1", assets: [asset] };
  assert.equal(releaseAssets(release).get(asset.name), asset);
  assert.equal(
    releaseAssets({
      ...release,
      assets: [
        { ...asset, browser_download_url: "https://example.com/file.apk" },
      ],
    }).size,
    0,
  );
  assert.equal(
    releaseAssets({ ...release, assets: [{ ...asset, size: 0 }] }).size,
    0,
  );
  assert.equal(releaseAssets({ tag_name: "v0.4.2" }).size, 0);
  assert.throws(() => releaseAssets({ ...release, prerelease: true }));
  assert.throws(() => releaseAssets({ ...release, draft: true }));
  assert.throws(() => releaseAssets({ ...release, tag_name: "../other" }));
});
