import { releaseAssets } from './releases.js';

async function refreshRelease() {
  const status = document.querySelector('#release-status');
  try {
    let response;
    try {
      response = await fetch('https://api.github.com/repos/Brkcvnt/sesli/releases/latest', { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw Error('GitHub yanıt vermedi');
    } catch {
      response = await fetch('./updates.json', { cache: 'no-cache', signal: AbortSignal.timeout(8000) });
    }
    if (!response.ok) throw Error('Sürüm alınamadı');
    const release = await response.json();
    const assets = releaseAssets(release);
    for (const element of document.querySelectorAll('[data-download]')) {
      const asset = assets.get(element.dataset.download);
      const link = document.createElement('a');
      link.href = asset?.browser_download_url || 'https://github.com/Brkcvnt/sesli/releases/latest';
      const alternate = element.classList.contains('alternate');
      if (!alternate) link.className = 'button primary';
      const labels = { 'Sesli-Kurulum.exe': 'Windows için indir ↓', 'Sesli-Kurulum-ARM64.exe': 'ARM64 sürümünü indir ↗', 'Sesli-Linux.deb': '.deb paketini indir ↓', 'Sesli-Linux.flatpak': 'Flatpak paketini indir ↗', 'Sesli-Android.apk': 'Android için indir ↓' };
      link.textContent = asset ? labels[element.dataset.download] : 'Paket için sürümleri gör ↗';
      if (asset) link.setAttribute('aria-label', `${labels[element.dataset.download]} · ${release.tag_name} · ${(asset.size / 1048576).toFixed(1)} MB`);
      element.replaceChildren(link);
    }
    const date = new Date(release.published_at);
    status.textContent = `${release.tag_name} · Son kararlı sürüm`;
    document.querySelector('#release-date').textContent = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    document.querySelector('#release-title').textContent = release.name || `Sesli ${release.tag_name}`;
    document.querySelector('#release-notes').textContent = release.body || 'Bu sürüm için yayın notu eklenmemiş.';
    document.querySelector('#release-link').href = `https://github.com/Brkcvnt/sesli/releases/tag/${encodeURIComponent(release.tag_name)}`;
  } catch {
    status.textContent = 'Sürüm bilgisi şu an alınamıyor. GitHub’dan son sürümü indirebilirsin.';
  }
}

refreshRelease();
setInterval(() => { if (!document.hidden) refreshRelease(); }, 5 * 60 * 1000);
