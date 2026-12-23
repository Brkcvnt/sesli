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
    calls++; assert.equal(url, "https://api.github.com/repos/Brkcvnt/sesli/releases/latest"); assert.ok(options.signal);
    return { ok: true, text: async () => JSON.stringify(value) };
  });
  const [a, b] = await Promise.all([provider(), provider()]);
  assert.equal(a, b); assert.equal(calls, 1);
  assert.deepEqual(a, { version, assets: { "windows-x64": { url: value.assets[0].browser_download_url, sha256, size: 123 } } });
  for (const invalid of [{ ...value, prerelease: true }, { ...value, tag_name: "v1.0.0-beta" }, { ...value, draft: true }])
    await assert.rejects(releaseProvider(async () => ({ ok: true, text: async () => JSON.stringify(invalid) }))());
  await assert.rejects(releaseProvider(async () => ({ ok: false }))());
});
