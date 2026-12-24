import { androidCommand } from "./android.js";

export async function startAndroidScreen({ audio, height, fps }, signal) {
  const id = crypto.randomUUID(), pc = new RTCPeerConnection({ iceServers: [] }), stream = new MediaStream();
  let context, node, destination, stopped = false, ready = false, timer, receive, abort;
  const capture = { stream, stop, onerror: null };
  function stop() {
    if (stopped) return;
    stopped = true; clearTimeout(timer);
    window.removeEventListener("sesli-android-screen", receive);
    signal?.removeEventListener("abort", abort);
    try { androidCommand({ type: "screen-stop", id }); } catch { /* Pencere kapanırken köprü de kapanabilir. */ }
    pc.close(); stream.getTracks().forEach(track => track.stop());
    node?.disconnect(); node?.port.close(); context?.close().catch(() => {});
  }
  try {
    if (audio) {
      context = new AudioContext({ sampleRate: 48000 }); await context.resume();
      await context.audioWorklet.addModule("/system-audio-worklet.js");
      node = new AudioWorkletNode(context, "sesli-system-audio", { numberOfInputs: 0, outputChannelCount: [2] });
      destination = context.createMediaStreamDestination(); node.connect(destination);
    }
    if (signal?.aborted) throw new DOMException("Paylaşım iptal edildi.", "AbortError");
    await new Promise((resolve, reject) => {
      function fail(error) { stop(); if (!ready) reject(error); else capture.onerror?.(error); }
      function connected() {
        if (!ready && !stopped && pc.connectionState === "connected" && stream.getVideoTracks().length) {
          ready = true; clearTimeout(timer); resolve();
        }
      }
      pc.ontrack = ({ track }) => { stream.addTrack(track); connected(); };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") fail(Error("Android ekran bağlantısı kesildi."));
        else connected();
      };
      receive = async ({ detail: data }) => {
        if (stopped || data.id !== id) return;
        try {
          if (data.type === "screen-ready") {
            if (data.audio && destination) stream.addTrack(destination.stream.getAudioTracks()[0]);
            else if (context) { node.disconnect(); context.close().catch(() => {}); }
          } else if (data.type === "screen-offer") {
            if (typeof data.data !== "string" || data.data.length > 64000 || pc.signalingState !== "stable") throw Error("Android ekran bağlantısı geçersiz.");
            await pc.setRemoteDescription({ type: "offer", sdp: data.data });
            await pc.setLocalDescription(await pc.createAnswer());
            // Yerel eş aynı telefondadır; STUN/TURN veya dış sinyal sunucusu kullanılmaz.
            if (pc.iceGatheringState !== "complete") await new Promise(done => {
              pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete" || stopped) done(); };
              if (stopped) done();
            });
            if (!stopped) androidCommand({ type: "screen-answer", id, sdp: pc.localDescription.sdp });
          } else if (data.type === "screen-audio" && node && context.state !== "closed") {
            if (typeof data.data !== "string" || data.data.length > 65536) throw Error("Android ses paketi geçersiz.");
            const bytes = Uint8Array.from(atob(data.data), c => c.charCodeAt(0));
            if (bytes.length % 4) throw Error("Android ses biçimi geçersiz.");
            const pcm = new DataView(bytes.buffer), samples = new Float32Array(bytes.length / 2);
            for (let i = 0; i < samples.length; i++) samples[i] = pcm.getInt16(i * 2, true) / 32768;
            node.port.postMessage(samples, [samples.buffer]);
            androidCommand({ type: "screen-audio-ack", id });
          } else if (data.type === "screen-ping") androidCommand({ type: "screen-alive", id });
          else if (data.type === "screen-error" || data.type === "screen-ended") fail(new DOMException(data.message || "Android ekran paylaşımı durduruldu.", data.type === "screen-ended" ? "AbortError" : "NotReadableError"));
        } catch (error) { fail(error); }
      };
      abort = () => fail(new DOMException("Paylaşım iptal edildi.", "AbortError"));
      window.addEventListener("sesli-android-screen", receive);
      signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => fail(Error("Android ekran izni veya bağlantısı zaman aşımına uğradı.")), 120000);
      androidCommand({ type: "screen-start", id, audio, height, fps });
    });
    return capture;
  } catch (error) { stop(); throw error; }
}
