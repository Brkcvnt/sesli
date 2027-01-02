export function isolatedDesktopAudio() {
  // v0.5.7 already excludes the Sesli process tree but predates the capability flag.
  const client = window.sesliClient;
  return !!window.chrome?.webview && (window.sesliDesktopAudioIsolated === true ||
    (window.sesliDesktopAudio === true && ["windows-x64", "windows-arm64"].includes(client?.platform) && client.version === "0.5.7"));
}
export async function startSystemAudio(signal, captureId) {
  const bridge = window.chrome?.webview;
  if (!isolatedDesktopAudio()) throw Error("Görüşme sesini dışarıda bırakan ses paylaşımı için Windows uygulamasını güncelle.");
  const id = crypto.randomUUID();
  const context = new AudioContext({ sampleRate: 48000 });
  let node, destination, onMessage, onSharedBuffer, sharedBuffer, onAbort, timer, started = false, stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    if (onMessage) bridge.removeEventListener("message", onMessage);
    if (onSharedBuffer) bridge.removeEventListener("sharedbufferreceived", onSharedBuffer);
    if (sharedBuffer) { try { bridge.releaseBuffer(sharedBuffer); } catch {} sharedBuffer = null; }
    try { bridge.postMessage({ type: "stopSystemAudio", id }); } catch { /* Pencere kapanırken köprü de kapanabilir. */ }
    destination?.stream.getTracks().forEach((track) => track.stop());
    node?.disconnect();
    node?.port.close();
    if (context.state !== "closed") context.close().catch(() => {});
  }
  try {
    await context.resume();
    await context.audioWorklet.addModule("/system-audio-worklet.js");
    if (signal?.aborted) throw new DOMException("Paylaşım iptal edildi.", "AbortError");
    node = new AudioWorkletNode(context, "sesli-system-audio", { numberOfInputs: 0, outputChannelCount: [2] });
    destination = context.createMediaStreamDestination();
    node.connect(destination);
    const capture = { stream: destination.stream, stop, onerror: null };
    await new Promise((resolve, reject) => {
      onMessage = ({ data }) => {
        if (data?.id !== id) return;
        if (data.type === "systemAudioReady") {
          if (data.sampleRate !== 48000 || data.channels !== 2) return reject(Error("Sistem sesi biçimi desteklenmiyor."));
          started = true;
          clearTimeout(timer);
          resolve();
        } else if (data.type === "systemAudioData" && started) {
          try {
            let samples;
            if (sharedBuffer && Number.isSafeInteger(data.byteLength) && data.byteLength > 0 && data.byteLength <= sharedBuffer.byteLength && data.byteLength % 8 === 0 && Number.isSafeInteger(data.sequence) && data.sequence > 0) {
              samples = new Float32Array(sharedBuffer, 0, data.byteLength / 4).slice();
            } else if (typeof data.data === "string" && data.data.length <= 524288) {
              const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0));
              if (bytes.byteLength % 8) return;
              samples = new Float32Array(bytes.buffer);
            } else return;
            node.port.postMessage(samples, [samples.buffer]);
            if (sharedBuffer) bridge.postMessage({ type: "systemAudioConsumed", id, sequence: data.sequence });
          } catch { /* Geçersiz ses paketi atlanır. */ }
        } else if (data.type === "systemAudioError") {
          const error = Error(data.message || "Windows sistem sesi durdu.");
          if (!started) reject(error);
          else { stop(); capture.onerror?.(error); }
        }
      };
      onSharedBuffer = (event) => {
        if (event.additionalData?.id !== id || event.additionalData?.type !== "systemAudioBuffer") return;
        const buffer = event.getBuffer();
        if (!(buffer instanceof ArrayBuffer) || !buffer.byteLength || buffer.byteLength > 768000 || buffer.byteLength % 8) {
          bridge.releaseBuffer(buffer);
          return onMessage({ data: { type: "systemAudioError", id, message: "Geçersiz sistem sesi tamponu." } });
        }
        if (sharedBuffer) bridge.releaseBuffer(sharedBuffer);
        sharedBuffer = buffer;
      };
      onAbort = () => { reject(new DOMException("Paylaşım iptal edildi.", "AbortError")); stop(); };
      bridge.addEventListener("message", onMessage);
      bridge.addEventListener("sharedbufferreceived", onSharedBuffer);
      signal?.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => onMessage({ data: { type: "systemAudioError", id, message: "Windows kaynak sesi zamanında başlatılamadı." } }), 15000);
      bridge.postMessage({ type: "startSystemAudio", id, ...(captureId ? { captureId } : {}), sharedBuffer: typeof bridge.releaseBuffer === "function" });
    });
    return capture;
  } catch (error) { stop(); throw error; }
}
