import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseProvider } from "../updates.js";

test("güncelleme yalnızca doğrulanabilir kararlı depo paketlerini verir ve istekleri birleştirir", async () => {
  let calls = 0;
  const version = "0.4.0", sha256 = "a".repeat(64);
  const value = { tag_name: "v" + version, assets: [
    { name: "Sesli-Kurulum.exe", browser_download_url: `https://github.com/Brkcvnt/sesli/releases/download/v${version}/Sesli-Kurulum.exe`, size: 123, digest: "sha256:" + sha256 },
    { name: "Sesli-Android.apk", browser_download_url: "https://example.com/evil.apk", size: 123, digest: "sha256:" + sha256 },
  ] };
  const provider = releaseProvider(async (url, options) => {
    calls++; assert.equal(url, "https://brkcvnt.github.io/sesli/updates.json"); assert.ok(options.signal);
    return { ok: true, text: async () => JSON.stringify(value) };
  });
  const [a, b] = await Promise.all([provider(), provider()]);
  assert.equal(a, b); assert.equal(calls, 1);
  assert.deepEqual(a, { version, assets: { "windows-x64": { url: value.assets[0].browser_download_url, sha256, size: 123 } } });
  for (const invalid of [{ ...value, prerelease: true }, { ...value, tag_name: "v1.0.0-beta" }, { ...value, draft: true }])
    await assert.rejects(releaseProvider(async () => ({ ok: true, text: async () => JSON.stringify(invalid) }))());
  await assert.rejects(releaseProvider(async () => ({ ok: false }))());
});

test("güncelleme sağlayıcısı sabit anahtarlı imzayı zorunlu tutar", async () => {
  const version = "0.4.1", file = "Sesli-Kurulum.exe";
  const url = `https://github.com/Brkcvnt/sesli/releases/download/v${version}/`;
  const value = { tag_name: "v" + version, assets: [
    { name: file, browser_download_url: url + file, size: 3, digest: "sha256:039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81" },
    { name: "update-signatures.json", browser_download_url: url + "update-signatures.json" },
  ] };
  const manifest = { version, signatures: { [file]: "zYFkPg/p7AtUdoN6L/ibJ1ZuWSENW+FDl4Obs457i16Bi5plVo/Z6WKUPzokuut3xFifMpL7S/zp2An+Jt39BA==" } };
  const request = async path => ({ ok: true, text: async () => JSON.stringify(path.endsWith("update-signatures.json") ? manifest : value) });
  assert.ok((await releaseProvider(request)()).assets["windows-x64"].signature);
  value.assets[0].size = 4;
  assert.deepEqual((await releaseProvider(request)()).assets, {});
  value.tag_name = "v0.5.2";
  value.assets.pop();
  value.assets[0].browser_download_url = "https://github.com/Brkcvnt/sesli/releases/download/v0.5.2/" + file;
  assert.deepEqual((await releaseProvider(request)()).assets, {});
});
