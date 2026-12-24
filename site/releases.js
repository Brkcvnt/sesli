const names = [
  "Sesli-Kurulum.exe",
  "Sesli-Kurulum-ARM64.exe",
  "Sesli-Linux.deb",
  "Sesli-Linux.flatpak",
  "Sesli-Android.apk",
];

export function releaseAssets(release) {
  if (
    release.draft ||
    release.prerelease ||
    !/^v\d+\.\d+\.\d+$/.test(release.tag_name)
  )
    throw Error("Geçersiz kararlı sürüm");
  return new Map(
    names.flatMap((name) => {
      const asset = release.assets?.find((item) => item.name === name);
      const expected = `https://github.com/Brkcvnt/sesli/releases/download/${release.tag_name}/${name}`;
      return asset?.browser_download_url === expected &&
        Number.isSafeInteger(asset.size) &&
        asset.size > 0
        ? [[name, asset]]
        : [];
    }),
  );
}
