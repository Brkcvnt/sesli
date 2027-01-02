import { test, expect } from "@playwright/test";
import { createApp } from "../server.js";
test("sesli/sessiz yayın ve kişisel izlemeyi bırakma", async ({ browser }, testInfo) => {
  const { server, io } = await createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const aContext = await browser.newContext({ permissions: ["microphone"] });
  const bContext = await browser.newContext({ permissions: ["microphone"] });
  try {
    const a = await aContext.newPage(),
      b = await bContext.newPage();
    for (const [page, name] of [
      [a, "Yayinci"],
      [b, "Izleyici"],
    ]) {
      await page.addInitScript(() => {
        const Peer = window.RTCPeerConnection;
        window.sesliDesktopAudio = true;
        window.sesliDesktopAudioIsolated = true;
        window.chrome ??= {};
        window.chrome.webview = { addEventListener() {}, removeEventListener() {}, postMessage() { throw Error("Pencere paylaşımı sistem sesini başlatmamalı."); } };
        window.testPeers = [];
        window.RTCPeerConnection = class extends Peer { constructor(...args) { super(...args); window.testPeers.push(this); } };
        navigator.mediaDevices.getDisplayMedia = async (options) => {
          if (
            window.captureFailure &&
            (!window.failSystemAudioOnly ||
              (options.audio && options.video.displaySurface !== "browser"))
          )
            throw new DOMException(
              window.captureFailureMessage || "Test ekran yakalama hatası",
              window.captureFailure,
            );
          window.captureOptions = options;
          const canvas = document.createElement("canvas");
          canvas.width = 320;
          canvas.height = 180;
          const paint = canvas.getContext("2d");
          paint.fillStyle = "#5865f2";
          paint.fillRect(0, 0, 320, 180);
          const capture = canvas.captureStream(30);
          const video = capture.getVideoTracks()[0];
          const settings = video.getSettings.bind(video);
          video.getSettings = () => ({ ...settings(), displaySurface: window.captureSurface || "window" });
          setInterval(() => paint.fillRect(0, 0, 320, 180), 100);
          if (options.audio) {
            const context = new AudioContext();
            await context.resume();
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            gain.gain.value = 0.1;
            const output = context.createMediaStreamDestination();
            oscillator.connect(gain).connect(output);
            oscillator.start();
            const audio = output.stream.getAudioTracks()[0];
            const audioSettings = audio.getSettings.bind(audio);
            audio.getSettings = () => ({ ...audioSettings(), restrictOwnAudio: window.ownAudio === true });
            capture.addTrack(audio);
            window.captureContext = context;
          }
          window.captureTracks = capture.getTracks();
          return capture;
        };
      });
      await page.goto(url);
      await page.locator("#name-input").fill(name + Date.now());
      await page.locator("[name=password]").fill("123456");
      await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
      await page.getByRole("button", { name: "Hesap aç" }).click();
      await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
      await page
        .locator("#rooms .room")
        .filter({ hasText: "Sohbet Salonu" })
        .click();
      await expect(page.locator("#leave-voice")).toBeVisible();
    }
    await a.evaluate(() => {
      window.captureFailure = "NotReadableError";
    });
    await a.locator("#share").click();
    if (await a.locator("#share-dialog").isVisible()) await a.locator("#start-share").click();
    await expect(a.locator("#voice-status")).toContainText(
      "İşletim sistemi ekranı yakalayamadı",
    );
    await expect(a.locator("#leave-voice")).toBeVisible();
    await a.evaluate(() => {
      window.captureFailure = "NotReadableError";
      window.captureFailureMessage = "Could not start audio source";
      window.failSystemAudioOnly = true;
    });
    await a.locator("#share").click();
    await a.locator("#share-audio").check();
    await a.locator("#share-dialog").evaluate(dialog => dialog.close());
    await a.locator("#share").click();
    if (await a.locator("#share-dialog").isVisible()) await a.locator("#start-share").click();
    await expect(a.locator("#voice-status")).toContainText(
      "Windows sistem sesini başlatamadı",
    );
    await a
      .getByRole("button", { name: "Sekme sesiyle tekrar dene", exact: true })
      .click();
    await expect(a.locator("#voice-status")).toContainText("Sesli yayın");
    expect(await a.evaluate(() => window.captureOptions.windowAudio)).toBe("window");
    expect(await a.evaluate(() => window.captureOptions.audio.restrictOwnAudio)).toBe(true);
    expect(
      await a.evaluate(() => window.captureOptions.video.displaySurface),
    ).toBe("browser");
    expect(await a.evaluate(() => window.captureOptions.systemAudio)).toBe(
      "exclude",
    );
    expect(
      await a.evaluate(() => window.captureOptions.audio.echoCancellation),
    ).toBe(false);
    await expect(b.getByRole("button", { name: "Yayını izle", exact: true })).toBeVisible();
    await expect(b.locator("video")).toBeHidden();
    expect(await b.locator("audio.screen-audio").evaluate(audio => audio.srcObject)).toBeNull();
    await b.getByRole("button", { name: "Yayını izle", exact: true }).click();
    await expect
      .poll(() => b.locator("video").evaluate((v) => v.videoWidth))
      .toBeGreaterThan(0);
    const energy = async () =>
      b.evaluate(async () => {
        const stream = document.querySelector("audio.screen-audio")?.srcObject;
        if (!stream) return 0;
        const context = new AudioContext();
        try {
          await context.resume();
          const analyser = context.createAnalyser();
          const silent = context.createGain();
          silent.gain.value = 0;
          context
            .createMediaStreamSource(stream)
            .connect(analyser)
            .connect(silent)
            .connect(context.destination);
          await new Promise((resolve) => setTimeout(resolve, 150));
          const samples = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(samples);
          return (
            samples.reduce((sum, value) => sum + value * value, 0) /
            samples.length
          );
        } finally {
          await context.close();
        }
      });
    await expect.poll(energy).toBeGreaterThan(0.0001);
    expect(await a.locator("#fps").inputValue()).toBe("30");
    const videoEncoding = () => a.evaluate(() => window.testPeers.flatMap(pc => pc.getSenders()).find(sender => sender.track?.kind === "video")?.getParameters().encodings[0]);
    await expect.poll(async () => (await videoEncoding())?.maxBitrate).toBe(1800000);
    expect((await videoEncoding()).maxFramerate).toBe(30);
    await expect(b.locator(".share-stage")).toBeVisible();
    await expect(b.locator(".call-dock")).toBeVisible();
    await b.screenshot({ path: testInfo.outputPath("webrtc-stage.png"), animations: "disabled" });
    await b
      .getByRole("button", { name: "İzlemeyi bırak", exact: true })
      .click();
    await expect(b.locator("video")).toBeHidden();
    await expect.poll(async () => (await videoEncoding())?.active).toBe(false);
    await expect.poll(() => a.evaluate(() => window.captureTracks.find(track => track.kind === "video").enabled)).toBe(false);
    expect(
      await b
        .locator("audio.screen-audio")
        .evaluate((audio) => audio.srcObject),
    ).toBeNull();
    await expect(b.locator("#leave-voice")).toBeVisible();
    await expect(a.locator("#share")).toHaveText("Yayını durdur");
    await b.getByRole("button", { name: "Yayını izle", exact: true }).click();
    await expect.poll(async () => (await videoEncoding())?.active).toBe(true);
    await expect.poll(() => a.evaluate(() => window.captureTracks.find(track => track.kind === "video").enabled)).toBe(true);
    await expect
      .poll(() => b.locator("video").evaluate((v) => v.videoWidth))
      .toBeGreaterThan(0);
    await a.locator("#share").click();
    if (await a.locator("#share-dialog").isVisible()) await a.locator("#start-share").click();
    expect(
      await a.evaluate(() =>
        window.captureTracks.every((t) => t.readyState === "ended"),
      ),
    ).toBe(true);
    await a.locator("#share").click();
    if (await a.locator("#share-dialog").isVisible()) await a.locator("#start-share").click();
    await expect(a.locator("#voice-status")).toContainText(
      "Windows sistem sesini başlatamadı",
    );
    await a
      .getByRole("button", { name: "Sessiz tekrar dene", exact: true })
      .click();
    await expect(a.locator("#voice-status")).toContainText("Sessiz yayın");
    expect(await a.evaluate(() => window.captureOptions.audio)).toBe(false);
    await a.locator("#share").click();
    if (await a.locator("#share-dialog").isVisible()) await a.locator("#start-share").click();
    await b.locator("#share").click();
    if (await b.locator("#share-dialog").isVisible()) await b.locator("#start-share").click();
    await expect(b.locator("#voice-status")).toContainText("Sessiz yayın");
    expect(await b.evaluate(() => window.captureOptions.audio)).toBe(false);
    await a.getByRole("button", { name: "Yayını izle", exact: true }).click();
    await expect
      .poll(() => a.locator("video").evaluate((v) => v.videoWidth))
      .toBeGreaterThan(0);
    await b.locator("#share").click();
    if (await b.locator("#share-dialog").isVisible()) await b.locator("#start-share").click();
    await a.evaluate(() => {
      window.captureFailure = null;
      window.sesliDesktopAudio = false;
      window.sesliDesktopAudioIsolated = false;
      window.captureSurface = "monitor";
      navigator.mediaDevices.getSupportedConstraints = () => ({ restrictOwnAudio: true });
    });
    await a.locator("#share").click();
    await a.locator("#share-audio").check();
    await a.locator("#start-share").click();
    await expect(a.locator("#voice-status")).toContainText("Sessiz yayın");
    expect(await a.evaluate(() => window.captureOptions.systemAudio)).toBe("include");
    expect(await a.evaluate(() => window.captureTracks.find(track => track.kind === "audio").readyState)).toBe("ended");
    await a.locator("#share").click();
    await a.evaluate(() => window.ownAudio = true);
    await a.locator("#share").click();
    await a.locator("#start-share").click();
    await expect(a.locator("#voice-status")).toContainText("Sesli yayın");
    await expect(b.locator("video")).toBeHidden();
    await a.locator("#share").click();
    await a.evaluate(() => {
      window.captureFailure = null;
      window.sesliDesktopAudio = true;
      window.sesliDesktopAudioIsolated = true;
      window.captureSurface = "monitor";
      const listeners = new Set();
      let timer,
        position = 0;
      const emit = (data) =>
        listeners.forEach((callback) => callback({ data }));
      window.chrome ??= {};
      window.chrome.webview = {
        addEventListener(_event, callback) {
          listeners.add(callback);
        },
        removeEventListener(_event, callback) {
          listeners.delete(callback);
        },
        postMessage(message) {
          if (message.type === "stopSystemAudio") {
            clearInterval(timer);
            window.nativeAudioStopped = true;
            return;
          }
          window.nativeAudioStopped = false;
          emit({
            type: "systemAudioReady",
            id: message.id,
            sampleRate: 48000,
            channels: 2,
          });
          timer = setInterval(() => {
            const samples = new Float32Array(1920);
            for (let i = 0; i < 960; i++) {
              const value =
                Math.sin((position++ * 2 * Math.PI * 440) / 48000) * 0.1;
              samples[i * 2] = value;
              samples[i * 2 + 1] = value;
            }
            const bytes = new Uint8Array(samples.buffer);
            emit({
              type: "systemAudioData",
              id: message.id,
              data: btoa(String.fromCharCode(...bytes)),
            });
          }, 20);
        },
      };
    });
    await a.locator("#share").click();
    await a.locator("#share-audio").check();
    await a.locator("#share-dialog").evaluate(dialog => dialog.close());
    await a.locator("#share").click();
    if (await a.locator("#share-dialog").isVisible()) await a.locator("#start-share").click();
    await expect(a.locator("#voice-status")).toContainText("Sesli yayın");
    expect(await a.evaluate(() => window.captureOptions.systemAudio)).toBe("exclude");
    await b.getByRole("button", { name: "Yayını izle", exact: true }).click();
    await expect.poll(energy).toBeGreaterThan(0.0001);
    await a.locator("#share").click();
    if (await a.locator("#share-dialog").isVisible()) await a.locator("#start-share").click();
    expect(await a.evaluate(() => window.nativeAudioStopped)).toBe(true);
    await a.evaluate(() => window.captureContext?.close());
  } finally {
    await aContext.close();
    await bContext.close();
    await new Promise((resolve) => io.close(resolve));
  }
});
