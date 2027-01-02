import { startSystemAudio } from "./native-audio.js";

export async function startWindowsScreen({ audio, height, fps }, signal) {
  const bridge = window.chrome?.webview;
  if (!window.sesliWindowsScreen || !bridge || ![720, 1080].includes(height) || ![30, 60].includes(fps))
    throw Error("Yerel ekran paylaşımı için Windows uygulamasını güncelle.");
  const id = crypto.randomUUID(), canvas = document.createElement("canvas"), context = canvas.getContext("2d", { alpha: false });
  const stream = canvas.captureStream(fps);
  const soundRequest = new AbortController();
  let shared, sound, stopped = false, ready = false, announced = false, sequence = 0, timer, receive, bufferReceived, abort;
  const capture = { stream, stop, onerror: null };
  function stop() {
    if (stopped) return;
    stopped = true; clearTimeout(timer);
    soundRequest.abort();
    signal?.removeEventListener("abort", abort);
    if (receive) bridge.removeEventListener("message", receive);
    if (bufferReceived) bridge.removeEventListener("sharedbufferreceived", bufferReceived);
    sound?.stop(); stream.getTracks().forEach(track => track.stop());
    try { bridge.postMessage({ type: "nativeScreenStop", id }); } catch { /* The native window may already be closed. */ }
    if (shared) { bridge.releaseBuffer(shared); shared = null; }
    canvas.width = canvas.height = 0;
  }
  try {
    if (signal?.aborted) throw new DOMException("Paylaşım iptal edildi.", "AbortError");
    await new Promise((resolve, reject) => {
      function fail(error) { stop(); if (!ready) reject(error); else capture.onerror?.(error); }
      bufferReceived = event => {
        if (stopped || event.additionalData?.type !== "nativeScreenBuffer" || event.additionalData?.id !== id) return;
        const buffer = event.getBuffer();
        if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 16 || buffer.byteLength > 1920 * 1080 * 4 || shared) {
          bridge.releaseBuffer(buffer); fail(Error("Windows görüntü tamponu geçersiz.")); return;
        }
        shared = buffer;
      };
      receive = ({ data }) => {
        if (stopped || data?.id !== id) return;
        try {
          if (data.type === "nativeScreenFrame") {
            const { width, height: frameHeight, byteLength } = data;
            if (!announced || !shared || !Number.isSafeInteger(data.sequence) || data.sequence <= sequence ||
                !Number.isInteger(width) || width < 2 || width > height * 16 / 9 || !Number.isInteger(frameHeight) || frameHeight < 2 || frameHeight > height ||
                byteLength !== width * frameHeight * 4 || byteLength > shared.byteLength) throw Error("Windows görüntü karesi geçersiz.");
            if (canvas.width !== width || canvas.height !== frameHeight) { canvas.width = width; canvas.height = frameHeight; }
            context.putImageData(new ImageData(new Uint8ClampedArray(shared, 0, byteLength), width, frameHeight), 0, 0);
            sequence = data.sequence;
            bridge.postMessage({ type: "nativeScreenConsumed", id, sequence });
            if (!ready) { ready = true; clearTimeout(timer); resolve(); }
          } else if (data.type === "nativeScreenReady") {
            if (data.fps !== fps || !["monitor", "window"].includes(data.surface)) throw Error("Windows ekran ayarı geçersiz.");
            announced = true;
            clearTimeout(timer); timer = setTimeout(() => fail(Error("Seçilen kaynaktan görüntü gelmedi. Pencereyi açıp yeniden dene.")), 10000);
          } else if (data.type === "nativeScreenError" || data.type === "nativeScreenEnded") {
            fail(new DOMException(data.message || "Ekran paylaşımı durduruldu.", data.type === "nativeScreenEnded" ? "AbortError" : "NativeCaptureError"));
          }
        } catch (error) { fail(error); }
      };
      abort = () => fail(new DOMException("Paylaşım iptal edildi.", "AbortError"));
      bridge.addEventListener("message", receive);
      bridge.addEventListener("sharedbufferreceived", bufferReceived);
      signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => fail(Error("Windows ekran seçimi zaman aşımına uğradı.")), 120000);
      bridge.postMessage({ type: "nativeScreenStart", id, audio: audio === true, height, fps });
    });
    if (audio) {
      sound = await startSystemAudio(soundRequest.signal, id);
      if (stopped || signal?.aborted) { sound.stop(); throw new DOMException("Paylaşım iptal edildi.", "AbortError"); }
      sound.onerror = error => { stop(); capture.onerror?.(error); };
      for (const track of sound.stream.getAudioTracks()) stream.addTrack(track);
    }
    return capture;
  } catch (error) { stop(); throw error; }
}
