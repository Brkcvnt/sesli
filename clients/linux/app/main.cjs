const { app, BrowserWindow, session, desktopCapturer, dialog, ipcMain, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { unlink } = require('node:fs/promises');
const { downloadDeb } = require('./package.cjs');
const path = require('node:path');
const origin = 'https://sesli-brkcvnt.onrender.com';
const flatpak = !!process.env.FLATPAK_ID;
const platform = flatpak ? 'linux-flatpak' : 'linux-deb';
const trusted = url => { try { return new URL(url).origin === origin; } catch { return false; } };
let window, updating = false;
function status(message, error = false, done = false) { window?.webContents.send('update-status', { message, error, done }); }
async function install() {
  if (updating) return;
  updating = true;
  try {
    const response = await fetch(origin + '/api/updates', { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('Güncelleme sunucusuna ulaşılamadı.');
    const release = await response.json(), asset = release.assets?.[platform];
    if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(release.version) || !asset) throw Error('Paket henüz hazır değil.');
    const a = release.version.split('.').map(Number), b = app.getVersion().split('.').map(Number);
    const changed = a.findIndex((value, i) => value !== b[i]);
    if (changed < 0 || a[changed] < b[changed]) { status('Uygulaman güncel.', false, true); return; }
    const answer = await dialog.showMessageBox(window, { type: 'question', buttons: ['Daha sonra', 'Güncelle'], defaultId: 1, cancelId: 0,
      title: 'Sesli güncellemesi', message: `Sesli ${release.version} kurulsun mu?`, detail: 'Kurulum için sistem onayı istenebilir. Uygulama yeniden başlayacak.' });
    if (answer.response !== 1) { status('Güncelleme ertelendi.', false, true); return; }
    if (flatpak) {
      status('Flatpak güncellemesi kuruluyor…');
      await promisify(execFile)('/app/lib/sesli/flatpak-update', [], { timeout: 330000 });
      const child = spawn('/usr/bin/flatpak-spawn', ['--latest-version', '/app/bin/sesli'], { detached: true, stdio: 'ignore' });
      await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
      child.unref(); app.exit(); return;
    }
    const directory = path.join(app.getPath('userData'), 'Updates');
    const file = await downloadDeb(release, directory, percent => status(`Paket indiriliyor · %${percent}`));
    try {
      status('Sistem kurulum onayını bekliyor…');
      await promisify(execFile)('/usr/bin/pkcon', ['--noninteractive', 'install-local', file], { timeout: 300000 });
      await unlink(file);
      app.relaunch(); app.exit();
    } finally { await unlink(file).catch(() => {}); }
  } catch (error) {
    const message = flatpak && error.code === 2 ? 'Flatpak deposunda güncel paket bulunamadı.' : error.cmd || error.code === 'ENOENT' ? 'Sistem kurulumu tamamlamadı. İzni kontrol et veya yazılım merkezini kullan.' : error.message;
    status('Güncelleme tamamlanamadı. ' + message, true);
  }
  finally { updating = false; }
}
app.setName('Sesli');
app.commandLine.appendSwitch('class', 'sesli');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { window?.show(); window?.focus(); });
  app.whenReady().then(async () => {
    window = new BrowserWindow({ width: 1280, height: 840, minWidth: 800, minHeight: 600, autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), additionalArguments: [`--sesli-version=${app.getVersion()}`, `--sesli-platform=${platform}`], contextIsolation: true, sandbox: true, nodeIntegration: false } });
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      callback(contents === window.webContents && trusted(details.requestingUrl) && (['display-capture', 'clipboard-sanitized-write', 'fullscreen'].includes(permission) || (permission === 'media' && details.mediaTypes?.every(type => type === 'audio'))));
    });
    session.defaultSession.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => contents === window.webContents && trusted(requestingOrigin) && (['display-capture', 'clipboard-sanitized-write', 'fullscreen'].includes(permission) || (permission === 'media' && details.mediaType === 'audio')));
    session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
      const respond = value => { try { callback(value); } catch {} };
      try {
        if (!request.userGesture || !trusted(request.securityOrigin) || request.frame !== window.webContents.mainFrame) return respond(null);
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        if (!sources.length) return respond(null);
        const selected = sources.length === 1 ? 0 : (await dialog.showMessageBox(window, { title: 'Ekran paylaş', message: 'Paylaşılacak ekran veya pencereyi seç.', buttons: [...sources.map(source => source.name), 'İptal'], cancelId: sources.length })).response;
        if (window.isDestroyed() || request.frame !== window.webContents.mainFrame) return respond(null);
        respond(selected < sources.length ? { video: sources[selected] } : null);
      } catch { respond(null); }
    });
    window.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    window.webContents.on('will-navigate', (event, url) => { if (!trusted(url)) { event.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
    ipcMain.handle('install-update', event => {
      if (event.senderFrame !== window.webContents.mainFrame || !trusted(event.senderFrame.url)) throw Error('İzin verilmedi.');
      return install();
    });
    if (process.argv.includes('--smoke-test')) {
      await window.loadURL('data:text/html,<title>Sesli smoke test</title>');
      if (!await window.webContents.executeJavaScript('typeof window.sesliUpdater.install === "function"')) throw Error('Güncelleme köprüsü bulunamadı.');
      app.exit(0);
    } else await window.loadURL(origin);
  }).catch(error => { console.error(error.message); app.exit(1); });
  app.on('window-all-closed', () => app.quit());
}
