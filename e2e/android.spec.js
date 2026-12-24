import { test, expect } from "@playwright/test";

test("Android görüşme kanalı durumu, çıkış ve hata iletisi", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { androidVoice } = await import("/android.js");
    const channel = new MessageChannel(), messages = [];
    channel.port1.onmessage = ({ data }) => messages.push(data);
    // Android portu ana belgeye, native kaynak (null) ile teslim eder.
    androidVoice(true);
    window.dispatchEvent(new MessageEvent("message", { data: "sesli-android", ports: [channel.port2], source: null }));
    document.getElementById("android-route").click();
    androidVoice(false);
    await new Promise(resolve => setTimeout(resolve, 30));
    let error;
    window.addEventListener("sesli-native-error", event => error = event.detail, { once: true });
    channel.port1.postMessage("Aygıt seçilemedi.");
    await new Promise(resolve => setTimeout(resolve, 30));
    channel.port1.close(); channel.port2.close();
    return { messages, error, visible: !document.getElementById("android-route").hidden };
  });
  expect(result).toEqual({ messages: ["voice-on", "client-info", "audio-route", "voice-off"], error: "Aygıt seçilemedi.", visible: true });
  expect(await page.locator("#android-route").evaluate(button => !button.closest("details"))).toBe(true);
});

test("Android ekran köprüsü görüntü ve PCM sesi üretir; iptal kaynakları kapatır", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { startAndroidScreen } = await import("/android-screen.js");
    const channel = new MessageChannel(), commands = [];
    let interval, paintTimer, nativePeer;
    const source = document.createElement("canvas"); source.width = 320; source.height = 180;
    source.getContext("2d").fillStyle = "#00ff00";
    source.getContext("2d").fillRect(0, 0, 320, 180);
    const pcm = new Uint8Array(9600), view = new DataView(pcm.buffer);
    for (let i = 0; i < 2400; i++) {
      const sample = Math.round(12000 * Math.sin(i * 2 * Math.PI * 440 / 48000));
      view.setInt16(i * 4, sample, true); view.setInt16(i * 4 + 2, sample, true);
    }
    const audio = btoa(String.fromCharCode(...pcm));
    channel.port1.onmessage = async ({ data }) => {
      if (!data.startsWith("{")) return;
      const command = JSON.parse(data); commands.push(command.type);
      if (command.type === "screen-start" && command.audio) {
        const send = value => channel.port1.postMessage(JSON.stringify({ id: command.id, ...value }));
        send({ type: "screen-ready", width: 320, height: 180, audio: true });
        nativePeer = new RTCPeerConnection({ iceServers: [] });
        nativePeer.addTrack(source.captureStream(command.fps).getVideoTracks()[0]);
        paintTimer = setInterval(() => source.getContext("2d").fillRect(0, 0, 320, 180), 16);
        await nativePeer.setLocalDescription(await nativePeer.createOffer());
        if (nativePeer.iceGatheringState !== "complete") await new Promise(resolve => nativePeer.onicegatheringstatechange = () => { if (nativePeer.iceGatheringState === "complete") resolve(); });
        send({ type: "screen-offer", data: nativePeer.localDescription.sdp });
        interval = setInterval(() => send({ type: "screen-audio", data: audio }), 50);
      } else if (command.type === "screen-answer") await nativePeer.setRemoteDescription({ type: "answer", sdp: command.sdp });
      else if (command.type === "screen-stop") { clearInterval(interval); clearInterval(paintTimer); nativePeer?.close(); }
    };
    window.dispatchEvent(new MessageEvent("message", { data: "sesli-android", ports: [channel.port2], source: null }));
    const controller = new AbortController();
    const capture = await startAndroidScreen({ audio: true, height: 720, fps: 60 }, controller.signal);
    const sender = new RTCPeerConnection(), viewer = new RTCPeerConnection(), relayed = new MediaStream();
    const gather = pc => pc.iceGatheringState === "complete" ? Promise.resolve() : new Promise(resolve => pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") resolve(); });
    viewer.ontrack = ({ track }) => relayed.addTrack(track);
    capture.stream.getTracks().forEach(track => sender.addTrack(track, capture.stream));
    await sender.setLocalDescription(await sender.createOffer()); await gather(sender);
    await viewer.setRemoteDescription(sender.localDescription); await viewer.setLocalDescription(await viewer.createAnswer()); await gather(viewer);
    await sender.setRemoteDescription(viewer.localDescription);
    const video = document.createElement("video"); video.muted = true; video.srcObject = relayed; await video.play();
    const context = new AudioContext({ sampleRate: 48000 }); await context.resume();
    const analyser = context.createAnalyser(); context.createMediaStreamSource(relayed).connect(analyser);
    await new Promise(resolve => setTimeout(resolve, 300));
    const samples = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(samples);
    const frame = document.createElement("canvas"); frame.width = 320; frame.height = 180;
    frame.getContext("2d").drawImage(video, 0, 0);
    const pixel = [...frame.getContext("2d").getImageData(160, 90, 1, 1).data];
    controller.abort();
    const stopped = capture.stream.getTracks().every(track => track.readyState === "ended");
    const pending = new AbortController(), waiting = startAndroidScreen({ audio: false, height: 720, fps: 30 }, pending.signal);
    await new Promise(resolve => setTimeout(resolve, 20)); pending.abort();
    let cancelled = false; try { await waiting; } catch (error) { cancelled = error.name === "AbortError"; }
    await new Promise(resolve => setTimeout(resolve, 20));
    sender.close(); viewer.close(); await context.close(); video.srcObject = null; channel.port1.close(); channel.port2.close();
    return { pixel, sound: samples.some(sample => Math.abs(sample) > 0.05), stopped, cancelled,
      answer: commands.includes("screen-answer"), audioAck: commands.includes("screen-audio-ack"), stops: commands.filter(type => type === "screen-stop").length };
  });
  expect(result.pixel[1]).toBeGreaterThan(200);
  expect(result.pixel[0]).toBeLessThan(30);
  expect(result).toMatchObject({ sound: true, stopped: true, cancelled: true, answer: true, audioAck: true, stops: 2 });
});
