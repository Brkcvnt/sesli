import { releaseAssets } from './releases.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* --------------------------------------------------------------------------
 * 1. Live GitHub Release Refresh (preserves existing releaseAssets() contract)
 * -------------------------------------------------------------------------- */
async function refreshRelease() {
  const status = document.querySelector('#release-status');
  const navVersion = document.querySelector('#nav-version span:last-child');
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
      'Sesli-Kurulum.exe': 'Windows için indir ↓',
      'Sesli-Kurulum-ARM64.exe': 'ARM64 sürümünü indir ↗',
      'Sesli-Linux.deb': '.deb paketini indir ↓',
      'Sesli-Linux.flatpak': 'Flatpak paketini indir ↗',
      'Sesli-Android.apk': 'Android için indir ↓',
    };

    for (const element of document.querySelectorAll('[data-download]')) {
      const asset = assets.get(element.dataset.download);
      const link = document.createElement('a');
      link.href = asset?.browser_download_url || 'https://github.com/Brkcvnt/sesli/releases/latest';
      const isAlternate = element.classList.contains('dl-alt') || element.classList.contains('alternate');
      if (!isAlternate) link.className = 'button primary';
      link.textContent = asset
        ? `${labels[element.dataset.download]} (${(asset.size / 1048576).toFixed(1)} MB)`
        : 'Paket için sürümleri gör ↗';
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
    document.querySelector('#release-notes').textContent = release.body || 'Bu sürüm için yayın notu eklenmemiş.';
    document.querySelector('#release-link').href = `https://github.com/Brkcvnt/sesli/releases/tag/${encodeURIComponent(release.tag_name)}`;
  } catch {
    status.textContent = 'Sürüm bilgisi şu an alınamıyor. GitHub’dan son sürümü indirebilirsin.';
  }
}

refreshRelease();
setInterval(() => {
  if (!document.hidden) refreshRelease();
}, 5 * 60 * 1000);

/* --------------------------------------------------------------------------
 * 2. Smart OS Detection for Download Card Highlight
 * -------------------------------------------------------------------------- */
function detectOS() {
  const ua = (navigator.userAgent || '').toLowerCase();
  const platform = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/win/.test(platform) || /windows/.test(ua)) return 'windows';
  if (/linux|x11/.test(platform) || /linux/.test(ua)) return 'linux';
  return null;
}

const os = detectOS();
if (os) {
  const card = document.querySelector(`.dl-card[data-os="${os}"]`);
  if (card) {
    card.classList.add('is-recommended');
    const badge = card.querySelector('.os-rec-badge');
    if (badge) badge.hidden = false;
  }
}

/* --------------------------------------------------------------------------
 * 3. Header Scroll State, Progress Bar & Mobile Menu
 * -------------------------------------------------------------------------- */
const header = document.querySelector('#site-header');
const scrollBar = document.querySelector('#scroll-bar');
const menuToggle = document.querySelector('#menu-toggle');
const navLinks = document.querySelector('#nav-links');

function updateScrollUI() {
  const y = window.scrollY;
  header?.classList.toggle('scrolled', y > 24);
  if (scrollBar) {
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? Math.min(100, Math.max(0, (y / docHeight) * 100)) : 0;
    scrollBar.style.width = `${pct}%`;
  }
}
window.addEventListener('scroll', updateScrollUI, { passive: true });
updateScrollUI();

if (menuToggle && navLinks) {
  menuToggle.addEventListener('click', () => {
    const open = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!open));
    navLinks.classList.toggle('is-open', !open);
  });
  for (const link of navLinks.querySelectorAll('a')) {
    link.addEventListener('click', () => {
      menuToggle.setAttribute('aria-expanded', 'false');
      navLinks.classList.remove('is-open');
    });
  }
}

/* --------------------------------------------------------------------------
 * 4. Scroll Reveal Observer
 * -------------------------------------------------------------------------- */
const reveals = document.querySelectorAll('.reveal');
if (reducedMotion || !('IntersectionObserver' in window)) {
  for (const el of reveals) el.classList.add('is-visible');
} else {
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
  );
  for (const el of reveals) observer.observe(el);
}

/* --------------------------------------------------------------------------
 * 5. Spotlight Mouse-Follow Glow on Cards + Magnetic Buttons
 * -------------------------------------------------------------------------- */
if (!reducedMotion) {
  for (const card of document.querySelectorAll('.spotlight')) {
    card.addEventListener('pointermove', e => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    });
  }

  for (const btn of document.querySelectorAll('.magnetic')) {
    btn.addEventListener('pointermove', e => {
      const rect = btn.getBoundingClientRect();
      const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.14;
      const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.18;
      btn.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = '';
    });
  }
}

/* --------------------------------------------------------------------------
 * 6. Interactive 3D Hero App Window + Personal %0–%200 Volume Mixer
 * -------------------------------------------------------------------------- */
const heroStage = document.querySelector('#hero-stage');
const appWindow = document.querySelector('#app-window');

if (heroStage && appWindow && !reducedMotion) {
  heroStage.addEventListener('pointermove', e => {
    const rect = heroStage.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    appWindow.style.transform = `rotateY(${(-3 + nx * 9).toFixed(2)}deg) rotateX(${(2 - ny * 7).toFixed(2)}deg)`;
  });
  heroStage.addEventListener('pointerleave', () => {
    appWindow.style.transform = 'rotateY(-5deg) rotateX(3deg)';
  });
}

const participantTiles = document.querySelectorAll('.p-tile');
const mixerUser = document.querySelector('#mixer-user');
const mixerRole = document.querySelector('#mixer-role');
const mixerRange = document.querySelector('#mixer-range');
const mixerValue = document.querySelector('#mixer-value');
let selectedUser = 'Ece';
let micOn = true;
let deafened = false;
let sharing = false;

for (const tile of participantTiles) {
  tile.addEventListener('click', () => {
    participantTiles.forEach(t => t.classList.remove('is-selected'));
    tile.classList.add('is-selected');
    selectedUser = tile.dataset.user;
    if (mixerUser) mixerUser.textContent = selectedUser;
    if (mixerRole) mixerRole.textContent = tile.dataset.role;
    const vol = tile.dataset.vol || '100';
    if (mixerRange) mixerRange.value = vol;
    if (mixerValue) mixerValue.textContent = `%${vol}`;
  });
}

if (mixerRange) {
  mixerRange.addEventListener('input', () => {
    const val = mixerRange.value;
    if (mixerValue) mixerValue.textContent = `%${val}`;
    const tag = document.querySelector(`#vol-tag-${selectedUser}`);
    if (tag) tag.textContent = `%${val}`;
    const activeTile = document.querySelector(`.p-tile[data-user="${selectedUser}"]`);
    if (activeTile) activeTile.dataset.vol = val;
  });
}

const ctrlMic = document.querySelector('#ctrl-mic');
const ctrlDeafen = document.querySelector('#ctrl-deafen');
const ctrlShare = document.querySelector('#ctrl-share');
const mockConnText = document.querySelector('#mock-conn-text');
const mockSelfDot = document.querySelector('#mock-self-dot');
const mockHint = document.querySelector('#mock-hint');

function syncMockControls() {
  if (ctrlMic) {
    ctrlMic.classList.toggle('is-active', micOn && !deafened);
    ctrlMic.classList.toggle('is-muted', !micOn || deafened);
    ctrlMic.setAttribute('aria-pressed', String(micOn && !deafened));
  }
  if (ctrlDeafen) {
    ctrlDeafen.classList.toggle('is-muted', deafened);
    ctrlDeafen.setAttribute('aria-pressed', String(deafened));
  }
  if (ctrlShare) {
    ctrlShare.classList.toggle('is-active', sharing);
    ctrlShare.setAttribute('aria-pressed', String(sharing));
  }
  if (mockSelfDot) {
    mockSelfDot.style.color = !micOn || deafened ? '#e03c8a' : '#5de8b0';
  }
  if (mockConnText) {
    if (deafened) mockConnText.textContent = 'Yerel sağırlaştırıldı';
    else if (sharing) mockConnText.textContent = 'Ekran paylaşılıyor';
    else if (!micOn) mockConnText.textContent = 'Mikrofon kapalı';
    else mockConnText.textContent = 'Sese bağlısın';
  }
  if (mockHint) {
    if (sharing) mockHint.textContent = 'Canlı yayın: 1080p · 60 FPS (sistem sesi dahil).';
    else if (deafened) mockHint.textContent = 'Yerel sağırlaştırma açık — diğerlerini etkilemez.';
    else if (!micOn) mockHint.textContent = 'Mikrofon kapalı. Ctrl+M ile tekrar açabilirsin.';
    else mockHint.textContent = 'Katılımcıya tıkla, sesi %0–%200 dene veya Ctrl+M bas.';
  }
}

ctrlMic?.addEventListener('click', () => {
  micOn = !micOn;
  syncMockControls();
});
ctrlDeafen?.addEventListener('click', () => {
  deafened = !deafened;
  syncMockControls();
});
ctrlShare?.addEventListener('click', () => {
  sharing = !sharing;
  syncMockControls();
});

window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    micOn = !micOn;
    syncMockControls();
  }
});

/* --------------------------------------------------------------------------
 * 7. Bento Interactive Controls (RNNoise Toggle & Quality Selector)
 * -------------------------------------------------------------------------- */
const rnnoiseToggle = document.querySelector('#rnnoise-toggle');
const rnnoiseLabel = document.querySelector('#rnnoise-label');
const eqStage = document.querySelector('#eq-stage');
let rnnoiseOn = true;

rnnoiseToggle?.addEventListener('click', () => {
  rnnoiseOn = !rnnoiseOn;
  rnnoiseToggle.classList.toggle('is-on', rnnoiseOn);
  rnnoiseToggle.setAttribute('aria-pressed', String(rnnoiseOn));
  if (rnnoiseLabel) rnnoiseLabel.textContent = rnnoiseOn ? 'RNNoise: Açık' : 'Ham Mikrofon';
  eqStage?.classList.toggle('is-noisy', !rnnoiseOn);
});

const qChips = document.querySelectorAll('.q-chip');
const qReadout = document.querySelector('#quality-readout');
for (const chip of qChips) {
  chip.addEventListener('click', () => {
    qChips.forEach(c => c.classList.remove('is-active'));
    chip.classList.add('is-active');
    if (qReadout) {
      const strong = document.createElement('strong');
      strong.textContent = chip.dataset.q;
      qReadout.replaceChildren('Hedef: ', strong);
    }
  });
}

/* --------------------------------------------------------------------------
 * 8. Live Harmonic Voice Waveform Canvas (Inside App Mockup)
 * -------------------------------------------------------------------------- */
const waveCanvas = document.querySelector('#wave-canvas');
if (waveCanvas) {
  const ctx = waveCanvas.getContext('2d');
  let phase = 0;

  function drawWave() {
    const w = waveCanvas.width;
    const h = waveCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const active = micOn && !deafened;
    const volScale = mixerRange ? Math.max(0.15, Math.min(1.6, Number(mixerRange.value) / 100)) : 1;
    const ampBase = active ? 11 * volScale : 2;

    const curves = [
      { color: 'rgba(93, 232, 176, 0.9)', width: 2.2, freq: 0.032, speed: 0.075, amp: ampBase },
      { color: 'rgba(224, 60, 138, 0.72)', width: 1.7, freq: 0.044, speed: -0.055, amp: ampBase * 0.72 },
      { color: 'rgba(255, 255, 255, 0.22)', width: 1.2, freq: 0.022, speed: 0.04, amp: ampBase * 0.45 },
    ];

    for (const c of curves) {
      ctx.beginPath();
      ctx.lineWidth = c.width;
      ctx.strokeStyle = c.color;
      for (let x = 0; x <= w; x += 2) {
        const envelope = Math.sin((x / w) * Math.PI);
        const y = h / 2 + Math.sin(x * c.freq + phase * c.speed * 18) * c.amp * envelope;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    if (!reducedMotion) {
      phase += 0.055;
      requestAnimationFrame(drawWave);
    }
  }
  drawWave();
}

/* --------------------------------------------------------------------------
 * 9. Ambient Harmonic Background Canvas
 * -------------------------------------------------------------------------- */
const ambientCanvas = document.querySelector('#ambient-canvas');
if (ambientCanvas && !reducedMotion) {
  const ctx = ambientCanvas.getContext('2d');
  let width = 0;
  let height = 0;
  let t = 0;
  let mx = 0.5;
  let my = 0.3;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    ambientCanvas.width = Math.floor(width * dpr);
    ambientCanvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener(
    'pointermove',
    e => {
      mx = e.clientX / Math.max(1, width);
      my = e.clientY / Math.max(1, height);
    },
    { passive: true }
  );
  resize();

  function renderAmbient() {
    ctx.clearRect(0, 0, width, height);

    // Subtle drifting magenta + mint aurora glows
    const g1x = width * (0.18 + mx * 0.08) + Math.sin(t * 0.35) * 40;
    const g1y = height * (0.18 + my * 0.06) + Math.cos(t * 0.28) * 30;
    const grad1 = ctx.createRadialGradient(g1x, g1y, 0, g1x, g1y, Math.max(width, height) * 0.42);
    grad1.addColorStop(0, 'rgba(190, 46, 118, 0.14)');
    grad1.addColorStop(1, 'rgba(190, 46, 118, 0)');
    ctx.fillStyle = grad1;
    ctx.fillRect(0, 0, width, height);

    const g2x = width * (0.82 - mx * 0.06) + Math.cos(t * 0.3) * 45;
    const g2y = height * (0.55 - my * 0.05) + Math.sin(t * 0.24) * 35;
    const grad2 = ctx.createRadialGradient(g2x, g2y, 0, g2x, g2y, Math.max(width, height) * 0.38);
    grad2.addColorStop(0, 'rgba(93, 232, 176, 0.085)');
    grad2.addColorStop(1, 'rgba(93, 232, 176, 0)');
    ctx.fillStyle = grad2;
    ctx.fillRect(0, 0, width, height);

    // Ultra-delicate acoustic wave horizon
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
    ctx.lineWidth = 1;
    const baseY = height * 0.72;
    for (let x = 0; x <= width; x += 24) {
      const y = baseY + Math.sin(x * 0.0045 + t) * 24 + Math.cos(x * 0.009 - t * 0.7) * 12;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    t += 0.008;
    requestAnimationFrame(renderAmbient);
  }
  renderAmbient();
}
