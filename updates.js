const names = {
  "windows-x64": "Sesli-Kurulum.exe",
  "windows-arm64": "Sesli-Kurulum-ARM64.exe",
  android: "Sesli-Android.apk",
  "linux-deb": "Sesli-Linux.deb",
  "linux-flatpak": "Sesli-Linux.flatpak",
};

export function releaseProvider(request = fetch) {
  let pending, until = 0;
  return () => {
    if (pending && Date.now() < until) return pending;
    until = Date.now() + 10 * 60000;
    pending = (async () => {
      const response = await request("https://api.github.com/repos/Brkcvnt/sesli/releases/latest", {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "Sesli-updater" },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error("Sürüm bilgisi alınamadı.");
      const text = await response.text();
      if (text.length > 1024 * 1024) throw Error("Sürüm yanıtı çok büyük.");
      const value = JSON.parse(text);
      if (value.draft || value.prerelease || !/^v(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(value.tag_name))
        throw Error("Geçersiz kararlı sürüm.");
      const assets = {};
      for (const [platform, name] of Object.entries(names)) {
        const asset = value.assets?.find(item => item.name === name);
        const url = `https://github.com/Brkcvnt/sesli/releases/download/${value.tag_name}/${name}`;
        if (asset?.browser_download_url !== url || !/^sha256:[a-f0-9]{64}$/.test(asset.digest || "") ||
            !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > 512 * 1024 * 1024) continue;
        assets[platform] = { url, sha256: asset.digest.slice(7), size: asset.size };
      }
      return { version: value.tag_name.slice(1), assets };
    })().catch(error => { until = Date.now() + 60000; throw error; });
    return pending;
  };
}
