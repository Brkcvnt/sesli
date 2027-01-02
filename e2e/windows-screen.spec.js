import { test, expect } from "@playwright/test";

for (const fps of [30, 60]) test(`Windows yerel yayın: ${fps} FPS, kaynak sesi, durdurma ve tampon temizliği`, async ({ page }) => {
  await page.goto("/gizlilik.html");
  const result = await page.evaluate(async fps => {
    const listeners = new Map(), buffers = new Set(), commands = [];
    let sequence = 0, timer, audioTimer, videoId, audioId, released = 0;
    const emit = data => { for (const handler of [...(listeners.get("message") || [])]) handler({ data }); };
    window.chrome ??= {}; window.sesliWindowsScreen = true; window.sesliDesktopAudioIsolated = true;
    navigator.mediaDevices.getDisplayMedia = () => { throw Error("Tarayıcı ekran yakalaması çağrılmamalı."); };
    const pixels = new ArrayBuffer(16); new Uint8Array(pixels).set([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]);
    window.chrome.webview = {
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      releaseBuffer(buffer) { if (!buffers.delete(buffer)) throw Error("Tampon iki kez bırakıldı."); released++; },
      postMessage(command) {
        commands.push(command);
        if (command.type === "nativeScreenStart") {
          videoId = command.id; buffers.add(pixels);
          for (const handler of listeners.get("sharedbufferreceived")) handler({ additionalData: { type: "nativeScreenBuffer", id: videoId }, getBuffer: () => pixels });
          emit({ type: "nativeScreenReady", id: videoId, fps: command.fps, surface: "window" });
          timer = setInterval(() => emit({ type: "nativeScreenFrame", id: videoId, sequence: ++sequence, width: 2, height: 2, byteLength: 16 }), 1000 / fps);
        } else if (command.type === "startSystemAudio") {
          if (command.captureId !== videoId) throw Error("Ses seçilen kaynağa bağlı değil.");
          audioId = command.id;
          emit({ type: "systemAudioReady", id: audioId, sampleRate: 48000, channels: 2 });
          const data = btoa(String.fromCharCode(...new Uint8Array(new Float32Array(1920).fill(0.125).buffer)));
          audioTimer = setInterval(() => emit({ type: "systemAudioData", id: audioId, data }), 20);
        } else if (command.type === "nativeScreenStop") clearInterval(timer);
        else if (command.type === "stopSystemAudio") clearInterval(audioTimer);
      },
    };
    const { startWindowsScreen } = await import("/windows-screen.js");
    const abort = new AbortController();
    const capture = await startWindowsScreen({ fps, height: 720, audio: true }, abort.signal);
    const video = document.createElement("video"); video.muted = true; video.srcObject = capture.stream; await video.play();
    await new Promise(resolve => setTimeout(resolve, 100));
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 2;
    const context = canvas.getContext("2d"); context.drawImage(video, 0, 0);
    const pixel = [...context.getImageData(0, 0, 1, 1).data];
    const settings = capture.stream.getVideoTracks()[0].getSettings();
    const audio = capture.stream.getAudioTracks().length;
    const ack = commands.filter(command => command.type === "nativeScreenConsumed").length;
    let ended; capture.onerror = error => ended = error.name;
    abort.abort(); capture.stop(); video.srcObject = null;
    return { pixel, fps: settings.frameRate, audio, ack, ended, released, stopped: capture.stream.getTracks().every(track => track.readyState === "ended"), listeners: [...listeners.values()].reduce((sum, value) => sum + value.size, 0), screenStopped: commands.some(command => command.type === "nativeScreenStop"), soundStopped: commands.some(command => command.type === "stopSystemAudio") };
  }, fps);
  expect(result.pixel).toEqual([255, 0, 0, 255]);
  expect(result.fps).toBe(fps); expect(result.audio).toBe(1); expect(result.ack).toBeGreaterThan(0);
  expect(result).toMatchObject({ ended: "AbortError", released: 1, stopped: true, listeners: 0, screenStopped: true, soundStopped: true });
});

test("Windows yerel yayın bozuk kareyi reddeder ve seçimi iptal eder", async ({ page }) => {
  await page.goto("/gizlilik.html");
  const result = await page.evaluate(async () => {
    let receive, buffers, stopped = false, released = false;
    window.sesliWindowsScreen = true; window.chrome ??= {};
    window.chrome.webview = {
      addEventListener(type, fn) { if (type === "message") receive = fn; else buffers = fn; }, removeEventListener() {},
      releaseBuffer() { released = true; },
      postMessage(command) {
        if (command.type === "nativeScreenStop") { stopped = true; return; }
        buffers({ additionalData: { type: "nativeScreenBuffer", id: command.id }, getBuffer: () => new ArrayBuffer(16) });
        receive({ data: { type: "nativeScreenReady", id: command.id, fps: 30, surface: "window" } });
        receive({ data: { type: "nativeScreenFrame", id: command.id, sequence: 1, width: 1920, height: 1080, byteLength: 16 } });
      },
    };
    try { await (await import("/windows-screen.js")).startWindowsScreen({ audio: false, height: 720, fps: 30 }); }
    catch (error) { return { message: error.message, stopped, released }; }
  });
  expect(result).toEqual({ message: "Windows görüntü karesi geçersiz.", stopped: true, released: true });
});

test("Windows uygulamasında paylaş düğmesi tarayıcı yerine yerel yakalamayı başlatır", async ({ page, context }) => {
  await context.grantPermissions(["microphone"]);
  await page.addInitScript(() => {
    let receive, onBuffer, timer, id, sequence = 0;
    window.sesliWindowsScreen = true; window.chrome ??= {};
    navigator.mediaDevices.getDisplayMedia = () => { window.browserCaptureCalled = true; throw Error("Tarayıcı yakalaması kullanılmamalı."); };
    window.chrome.webview = {
      addEventListener(type, handler) { if (type === "sharedbufferreceived") onBuffer = handler; else { const previous = receive; receive = event => { previous?.(event); handler(event); }; } },
      removeEventListener() {}, releaseBuffer() {},
      postMessage(command) {
        if (command.type === "nativeScreenStart") {
          window.nativeStarts = (window.nativeStarts || 0) + 1; id = command.id;
          window.nativeStopped = false;
          if (window.nativeFailure) { receive({ data: { type: "nativeScreenError", id, message: "Windows ekran karesi alınamadı (8001010E)." } }); return; }
          const pixels = new ArrayBuffer(16); new Uint8Array(pixels).fill(255);
          onBuffer({ additionalData: { type: "nativeScreenBuffer", id }, getBuffer: () => pixels });
          receive({ data: { type: "nativeScreenReady", id, fps: command.fps, surface: "window" } });
          timer = setInterval(() => receive({ data: { type: "nativeScreenFrame", id, width: 2, height: 2, byteLength: 16, sequence: ++sequence } }), 16);
        } else if (command.type === "nativeScreenStop") { clearInterval(timer); window.nativeStopped = true; }
      },
    };
  });
  await page.goto("/");
  await page.locator("#name-input").fill("Yerel" + Date.now());
  await page.locator("[name=password]").fill("123456");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  await page.getByRole("button", { name: "Sunucu oluştur", exact: true }).click();
  await page.getByLabel("Sunucu adı", { exact: true }).fill("Yerel yayın testi");
  await page.getByRole("button", { name: "Oluştur", exact: true }).click();
  await expect(page.locator("#server-name")).toHaveText("Yerel yayın testi");
  await page.locator("#rooms .room").filter({ hasText: "Sohbet Salonu" }).click();
  await page.evaluate(() => window.nativeFailure = true);
  await page.locator("#share").click();
  await page.locator("#start-share").click();
  await expect(page.locator("#voice-status")).toContainText("8001010E");
  await expect(page.locator("#voice-status")).not.toContainText("Ekran kayıt iznini kontrol et");
  await expect(page.locator("#share")).toBeEnabled();
  await page.evaluate(() => window.nativeFailure = false);
  await page.locator("#share").click();
  await expect(page.locator("#share-dialog")).toBeVisible();
  await page.locator("#start-share").click();
  await expect(page.locator("#voice-status")).toContainText("Sessiz yayın");
  expect(await page.evaluate(() => window.nativeStarts)).toBe(2);
  expect(await page.evaluate(() => !!window.browserCaptureCalled)).toBe(false);
  await page.locator("#share").click();
  expect(await page.evaluate(() => window.nativeStopped)).toBe(true);
});
