// @ts-check
import { logError } from "./logger.js";
import { verifyPackage } from "./signatures.js";
const names = {
  "windows-x64": "Sesli-Kurulum.exe",
  "windows-arm64": "Sesli-Kurulum-ARM64.exe",
  android: "Sesli-Android.apk",
  "linux-deb": "Sesli-Linux.deb",
  "linux-flatpak": "Sesli-Linux.flatpak",
};

export function releaseProvider(request = fetch) {
  /** @type {Promise<import('./contracts.js').UpdateRelease> | undefined} */
  let pending;
  let until = 0;
  return () => {
    if (pending && Date.now() < until) return pending;
    until = Date.now() + 10 * 60000;
    pending = (async () => {
      const response = await request("https://brkcvnt.github.io/sesli/updates.json", {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "Sesli-updater" },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error("Sürüm bilgisi alınamadı.");
      const text = await response.text();
      if (text.length > 1024 * 1024) throw Error("Sürüm yanıtı çok büyük.");
      const value = JSON.parse(text);
      if (value.draft || value.prerelease || !/^v(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(value.tag_name))
        throw Error("Geçersiz kararlı sürüm.");
      /** @type {Record<string, import('./contracts.js').UpdateAsset>} */
      const assets = {};
      const signatureFile = value.assets?.find(/** @param {{name:string}} item */ item => item.name === "update-signatures.json");
      /** @type {Record<string,string>} */
      let signatures = {};
      if (signatureFile?.browser_download_url === `https://github.com/Brkcvnt/sesli/releases/download/${value.tag_name}/update-signatures.json`) {
        const signed = await request(signatureFile.browser_download_url, { signal: AbortSignal.timeout(8000) });
        if (!signed.ok) throw Error("Güncelleme imzası alınamadı.");
        const body = await signed.text(); if (body.length > 16384) throw Error("İmza yanıtı çok büyük.");
        const manifest = JSON.parse(body);
        if (manifest.version !== value.tag_name.slice(1)) throw Error("İmza sürümü uyuşmuyor.");
        signatures = manifest.signatures || {};
      }
      for (const [platform, name] of Object.entries(names)) {
        const asset = value.assets?.find(/** @param {{name:string}} item */ item => item.name === name);
        const url = `https://github.com/Brkcvnt/sesli/releases/download/${value.tag_name}/${name}`;
        if (asset?.browser_download_url !== url || !/^sha256:[a-f0-9]{64}$/.test(asset.digest || "") ||
            !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > 512 * 1024 * 1024) continue;
        /** @type {import('./contracts.js').UpdateAsset} */
        const entry = { url, sha256: asset.digest.slice(7), size: asset.size };
        if (signatures[name]) {
          entry.signature = signatures[name];
          if (!verifyPackage(value.tag_name.slice(1), name, entry)) continue;
        } else if (signatureFile || Number(value.tag_name.slice(1).split(".")[0]) > 0 || Number(value.tag_name.slice(1).split(".")[1]) > 5 || Number(value.tag_name.slice(1).split(".")[1]) === 5 && Number(value.tag_name.slice(1).split(".")[2]) >= 2) continue;
        assets[platform] = entry;
      }
      return { version: value.tag_name.slice(1), assets };
    })().catch(error => { logError("updates.fetch", error); until = Date.now() + 60000; throw error; });
    return pending;
  };
}
