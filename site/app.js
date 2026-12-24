import { releaseAssets } from './releases.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* --------------------------------------------------------------------------
 * Safe Markdown-to-DOM Renderer for Release Notes (Zero innerHTML)
 * -------------------------------------------------------------------------- */
function appendInlineFormatted(parent, text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      parent.appendChild(strong);
    } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const code = document.createElement('code');
      code.textContent = part.slice(1, -1);
      parent.appendChild(code);
    } else if (part) {
      parent.appendChild(document.createTextNode(part));
    }
  }
}

function renderReleaseNotes(container, body) {
  container.replaceChildren();
  const lines = String(body || 'Bu sürüm için yayın notu eklenmemiş.').split(/\r?\n/);
  let list = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      list = null;
      continue;
    }
    if (line.startsWith('#')) {
      list = null;
      const heading = document.createElement('h4');
      heading.textContent = line.replace(/^#+\s*/, '');
      container.appendChild(heading);
    } else if (/^[-*]\s+/.test(line)) {
      if (!list) {
        list = document.createElement('ul');
        container.appendChild(list);
      }
      const li = document.createElement('li');
      appendInlineFormatted(li, line.replace(/^[-*]\s+/, ''));
      list.appendChild(li);
    } else {
      list = null;
      const p = document.createElement('p');
      appendInlineFormatted(p, line);
      container.appendChild(p);
    }
  }
}

/* --------------------------------------------------------------------------
 * 1. Live GitHub Release Info (preserves releaseAssets() contract)
 * -------------------------------------------------------------------------- */
async function refreshRelease() {
  const status = document.querySelector('#release-status');
  const navVersion = document.querySelector('#nav-version');
  try {
    let response;
    try {
      response = await fetch('https://api.github.com/repos/Brkcvnt/sesli/releases/latest', {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error('GitHub yanıt vermedi');
    } catch {
      response = await fetch('./updates.json', {
        cache: 'no-cache',
        signal: AbortSignal.timeout(8000),
      });
    }
    if (!response.ok) throw Error('Sürüm alınamadı');
    const release = await response.json();
    const assets = releaseAssets(release);
    const labels = {
      'Sesli-Kurulum.exe': 'Windows için indir',
      'Sesli-Kurulum-ARM64.exe': 'ARM64 sürümünü indir ↗',
      'Sesli-Linux.deb': '.deb paketini indir',
      'Sesli-Linux.flatpak': 'Flatpak paketini indir ↗',
      'Sesli-Android.apk': 'Android için indir',
    };

    for (const element of document.querySelectorAll('[data-download]')) {
      const asset = assets.get(element.dataset.download);
      const link = document.createElement('a');
      link.href = asset?.browser_download_url || 'https://github.com/Brkcvnt/sesli/releases/latest';
      const isAlt = element.classList.contains('dl-alt');
      if (!isAlt) link.className = 'button';
      link.textContent = asset
        ? `${labels[element.dataset.download]} (${(asset.size / 1048576).toFixed(1)} MB)`
        : 'Sürümleri gör ↗';
      if (asset) {
        link.setAttribute(
          'aria-label',
          `${labels[element.dataset.download]} · ${release.tag_name} · ${(asset.size / 1048576).toFixed(1)} MB`
        );
      }
      element.replaceChildren(link);
    }

    const date = new Date(release.published_at);
    status.textContent = `${release.tag_name} · Son kararlı sürüm`;
    if (navVersion) navVersion.textContent = release.tag_name;
    document.querySelector('#release-date').textContent = Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    document.querySelector('#release-title').textContent = release.name || `Sesli ${release.tag_name}`;
    renderReleaseNotes(document.querySelector('#release-notes'), release.body);
    document.querySelector('#release-link').href = `https://github.com/Brkcvnt/sesli/releases/tag/${encodeURIComponent(release.tag_name)}`;
  } catch {
    status.textContent = 'Sürüm bilgisi şu an alınamıyor.';
  }
}

refreshRelease();
setInterval(() => {
  if (!document.hidden) refreshRelease();
}, 5 * 60 * 1000);

/* --------------------------------------------------------------------------
 * 2. Smart OS Highlight
 * -------------------------------------------------------------------------- */
const ua = (navigator.userAgent || '').toLowerCase();
const platform = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
const detected = /android/.test(ua)
  ? 'android'
  : /win/.test(platform) || /windows/.test(ua)
    ? 'windows'
    : /linux|x11/.test(platform) || /linux/.test(ua)
      ? 'linux'
      : null;

if (detected) {
  const card = document.querySelector(`.dl-card[data-os="${detected}"]`);
  if (card) {
    card.classList.add('is-recommended');
    const tag = card.querySelector('.rec-tag');
    if (tag) tag.hidden = false;
  }
}

/* --------------------------------------------------------------------------
 * 3. Topbar Scroll State & Mobile Menu
 * -------------------------------------------------------------------------- */
const topbar = document.querySelector('#topbar');
const menuToggle = document.querySelector('#menu-toggle');
const navLinks = document.querySelector('#nav-links');

window.addEventListener(
  'scroll',
  () => topbar?.classList.toggle('scrolled', window.scrollY > 12),
  { passive: true }
);

menuToggle?.addEventListener('click', () => {
  const open = menuToggle.getAttribute('aria-expanded') === 'true';
  menuToggle.setAttribute('aria-expanded', String(!open));
  navLinks?.classList.toggle('is-open', !open);
});

for (const link of document.querySelectorAll('#nav-links a')) {
  link.addEventListener('click', () => {
    menuToggle?.setAttribute('aria-expanded', 'false');
    navLinks?.classList.remove('is-open');
  });
}

/* --------------------------------------------------------------------------
 * 4. Interactive Studio Window
 * -------------------------------------------------------------------------- */
const cards = document.querySelectorAll('.call-card');
const mixerUser = document.querySelector('#mixer-user');
const mixerRole = document.querySelector('#mixer-role');
const mixerRange = document.querySelector('#mixer-range');
const mixerValue = document.querySelector('#mixer-value');
const connStatus = document.querySelector('#conn-status');
const stageCaption = document.querySelector('#stage-caption');
const ctrlMic = document.querySelector('#ctrl-mic');
const ctrlDeafen = document.querySelector('#ctrl-deafen');
const ctrlShare = document.querySelector('#ctrl-share');

let selectedUser = 'Ece';
let micOn = true;
let deafened = false;
let sharing = false;
let rnnoiseOn = true;

for (const card of cards) {
  card.addEventListener('click', () => {
    cards.forEach(c => c.classList.remove('is-selected'));
    card.classList.add('is-selected');
    selectedUser = card.dataset.user;
    if (mixerUser) mixerUser.textContent = selectedUser;
    if (mixerRole) mixerRole.textContent = card.dataset.role;
    const vol = card.dataset.vol || '100';
    if (mixerRange) mixerRange.value = vol;
    if (mixerValue) mixerValue.textContent = `%${vol}`;
  });
}

mixerRange?.addEventListener('input', () => {
  const val = mixerRange.value;
  if (mixerValue) mixerValue.textContent = `%${val}`;
  const tag = document.querySelector(`#vol-tag-${selectedUser}`);
  if (tag) tag.textContent = `%${val}`;
  const card = document.querySelector(`.call-card[data-user="${selectedUser}"]`);
  if (card) card.dataset.vol = val;
});

function syncControls() {
  ctrlMic?.classList.toggle('is-on', micOn && !deafened);
  ctrlMic?.classList.toggle('is-muted', !micOn || deafened);
  ctrlMic?.setAttribute('aria-pressed', String(micOn && !deafened));

  ctrlDeafen?.classList.toggle('is-muted', deafened);
  ctrlDeafen?.setAttribute('aria-pressed', String(deafened));

  ctrlShare?.classList.toggle('is-on', sharing);
  ctrlShare?.setAttribute('aria-pressed', String(sharing));

  if (connStatus) {
    connStatus.textContent = deafened
      ? 'Yerel sağırlaştırıldı'
      : sharing
        ? 'Ekran paylaşılıyor'
        : !micOn
          ? 'Mikrofon kapalı'
          : 'Sese bağlısın';
  }
  if (stageCaption) {
    stageCaption.textContent = deafened
      ? 'Yerel sağırlaştırma açık — diğer katılımcıları etkilemez.'
      : sharing
        ? 'Canlı yayın: 1080p · 60 FPS (sistem sesi dahil).'
        : !micOn
          ? 'Mikrofon kapalı. Ctrl+M ile tekrar açabilirsin.'
          : 'Katılımcıya tıkla, ses seviyesini %0–%200 dene veya Ctrl+M bas.';
  }
}

ctrlMic?.addEventListener('click', () => { micOn = !micOn; syncControls(); });
ctrlDeafen?.addEventListener('click', () => { deafened = !deafened; syncControls(); });
ctrlShare?.addEventListener('click', () => { sharing = !sharing; syncControls(); });

window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    micOn = !micOn;
    syncControls();
  }
});

/* --------------------------------------------------------------------------
 * 5. Feature Matrix Interactions
 * -------------------------------------------------------------------------- */
const rnToggle = document.querySelector('#rnnoise-toggle');
const eqStage = document.querySelector('#eq-stage');
const stageRnBadge = document.querySelector('#stage-rn-badge');

rnToggle?.addEventListener('click', () => {
  rnnoiseOn = !rnnoiseOn;
  rnToggle.classList.toggle('is-on', rnnoiseOn);
  rnToggle.setAttribute('aria-pressed', String(rnnoiseOn));
  rnToggle.textContent = rnnoiseOn ? 'RNNoise: Açık' : 'Ham mikrofon';
  eqStage?.classList.toggle('is-noisy', !rnnoiseOn);
  if (stageRnBadge) stageRnBadge.textContent = rnnoiseOn ? 'RNNoise · 48 kHz' : 'Ham mikrofon';
});

const segButtons = document.querySelectorAll('.seg-btn');
const qualityReadout = document.querySelector('#quality-readout');
for (const btn of segButtons) {
  btn.addEventListener('click', () => {
    segButtons.forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    if (qualityReadout) qualityReadout.textContent = btn.dataset.q;
  });
}

/* --------------------------------------------------------------------------
 * 6. Minimal Studio Oscilloscope Canvas (pauses when off-screen or hidden)
 * -------------------------------------------------------------------------- */
const waveCanvas = document.querySelector('#wave-canvas');
if (waveCanvas) {
  const ctx = waveCanvas.getContext('2d');
  let phase = 0;
  let waveVisible = true;
  let rafId = null;

  function draw() {
    rafId = null;
    const w = waveCanvas.width;
    const h = waveCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const active = micOn && !deafened;
    const gain = mixerRange ? Math.max(0.15, Math.min(1.5, Number(mixerRange.value) / 100)) : 1;
    const amp = active ? 13 * gain : 1.5;

    const layers = [
      { color: 'rgba(82, 224, 165, 0.85)', width: 1.8, freq: 0.017, speed: 1.0, scale: 1 },
      { color: 'rgba(255, 255, 255, 0.25)', width: 1.2, freq: 0.029, speed: -0.7, scale: 0.55 },
    ];

    if (!rnnoiseOn && active) {
      layers.push({ color: 'rgba(214, 51, 127, 0.5)', width: 1, freq: 0.09, speed: 2.3, scale: 0.45 });
    }

    for (const l of layers) {
      ctx.beginPath();
      ctx.strokeStyle = l.color;
      ctx.lineWidth = l.width;
      for (let x = 0; x <= w; x += 4) {
        const env = Math.sin((x / w) * Math.PI);
        const y = h / 2 + Math.sin(x * l.freq + phase * l.speed) * amp * l.scale * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    if (!reducedMotion && waveVisible && !document.hidden) {
      phase += 0.045;
      rafId = requestAnimationFrame(draw);
    }
  }

  function scheduleDraw() {
    if (!reducedMotion && waveVisible && !document.hidden && rafId === null) {
      rafId = requestAnimationFrame(draw);
    }
  }

  if ('IntersectionObserver' in window) {
    const waveObserver = new IntersectionObserver(entries => {
      waveVisible = entries[0]?.isIntersecting ?? true;
      if (waveVisible) scheduleDraw();
      else if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    });
    waveObserver.observe(waveCanvas);

    if (eqStage) {
      const eqObserver = new IntersectionObserver(entries => {
        eqStage.classList.toggle('is-paused', !entries[0]?.isIntersecting);
      });
      eqObserver.observe(eqStage);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!document.hidden) {
      scheduleDraw();
    }
  });

  draw();
}
