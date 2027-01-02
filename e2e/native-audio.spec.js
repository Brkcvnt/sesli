import { test, expect } from "@playwright/test";

test("yalıtılmış sistem sesi eski güvensiz istemcide açılmaz; doğrulanmış 0.5.7 korunur", async ({ page }) => {
  await page.goto("/gizlilik.html");
  const supported = await page.evaluate(async () => {
    const { isolatedDesktopAudio } = await import("/native-audio.js");
    window.chrome ??= {}; window.chrome.webview = {};
    window.sesliDesktopAudio = true;
    window.sesliClient = { platform: "windows-x64", version: "0.5.6" };
    const old = isolatedDesktopAudio();
    window.sesliClient.version = "0.5.7";
    const verified = isolatedDesktopAudio();
    window.sesliClient.version = "0.5.8";
    const unknown = isolatedDesktopAudio();
    window.sesliDesktopAudioIsolated = true;
    return { old, verified, unknown, capability: isolatedDesktopAudio() };
  });
  expect(supported).toEqual({ old: false, verified: true, unknown: false, capability: true });
});

test("paylaşılan sistem sesi tamponu kopyalanır, onaylanır ve bırakılır", async ({ page }) => {
  await page.goto("/");
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  const result = await page.evaluate(async () => {
    const listeners = new Map();
    const emit = (type, event) => listeners.get(type)?.(event);
    let timer, position = 0, sequence = 0, pending = false, buffer, id;
    let consumed = 0, released = 0, stopped = 0, sharedRequested = false;
    window.sesliDesktopAudio = true;
    window.sesliDesktopAudioIsolated = true;
    window.chrome ??= {};
    window.chrome.webview = {
      addEventListener(type, handler) { listeners.set(type, handler); },
      removeEventListener(type) { listeners.delete(type); },
      releaseBuffer(value) { if (value === buffer) released++; },
      postMessage(message) {
        if (message.type === "stopSystemAudio") { clearInterval(timer); stopped++; return; }
        if (message.type === "systemAudioConsumed") {
          if (!pending || message.sequence !== sequence || message.id !== id) throw Error("Geçersiz tampon onayı");
          consumed++; pending = false;
          new Float32Array(buffer).fill(NaN);
          return;
        }
        sharedRequested = message.sharedBuffer;
        id = message.id;
        buffer = new ArrayBuffer(768000);
        emit("sharedbufferreceived", { additionalData: { type: "systemAudioBuffer", id: "stale" }, getBuffer() { throw Error("Eski tampon okunmamalı"); } });
        emit("sharedbufferreceived", { additionalData: { type: "systemAudioBuffer", id }, getBuffer: () => buffer });
        emit("message", { data: { type: "systemAudioReady", id, sampleRate: 48000, channels: 2 } });
        emit("message", { data: { type: "systemAudioData", id, byteLength: 768008, sequence: 1 } });
        timer = setInterval(() => {
          if (pending) return;
          const samples = new Float32Array(buffer, 0, 1920);
          for (let i = 0; i < 960; i++) samples[i * 2] = samples[i * 2 + 1] = Math.sin(position++ * 2 * Math.PI * 440 / 48000) * 0.1;
          pending = true;
          emit("message", { data: { type: "systemAudioData", id, byteLength: 7680, sequence: ++sequence } });
        }, 20);
      },
    };
    const { startSystemAudio } = await import("/native-audio.js");
    const capture = await startSystemAudio();
    const context = new AudioContext();
    try {
      await context.resume();
      const analyser = context.createAnalyser();
      const silent = context.createGain(); silent.gain.value = 0;
      context.createMediaStreamSource(capture.stream).connect(analyser).connect(silent).connect(context.destination);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const samples = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(samples);
      const energy = samples.reduce((sum, value) => sum + value * value, 0) / samples.length;
      capture.stop(); capture.stop();
      return { energy, consumed, released, stopped, sharedRequested, listeners: listeners.size };
    } finally { capture.stop(); await context.close(); }
  });
  expect(result.energy).toBeGreaterThan(0.0001);
  expect(result.consumed).toBeGreaterThan(2);
  expect(result).toMatchObject({ released: 1, stopped: 1, sharedRequested: true, listeners: 0 });
});

