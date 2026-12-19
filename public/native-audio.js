export async function startSystemAudio(signal) {
  const bridge = window.chrome?.webview;
  if (!window.sesliDesktopAudio || !bridge) throw Error("Yerel sistem sesi yalnızca Windows uygulamasında kullanılabilir.");
  const id = crypto.randomUUID();
  const context = new AudioContext({ sampleRate: 48000 });
  let node, destination, onMessage, onAbort, started = false;
  function stop() {
    signal?.removeEventListener("abort", onAbort);
    if (onMessage) bridge.removeEventListener("message", onMessage);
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
          resolve();
        } else if (data.type === "systemAudioData" && started && typeof data.data === "string" && data.data.length <= 524288) {
          try {
            const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0));
            if (bytes.byteLength % 8) return;
            const samples = new Float32Array(bytes.buffer);
            node.port.postMessage(samples, [samples.buffer]);
          } catch { /* Geçersiz ses paketi atlanır. */ }
        } else if (data.type === "systemAudioError") {
          const error = Error(data.message || "Windows sistem sesi durdu.");
          if (!started) reject(error);
          else { stop(); capture.onerror?.(error); }
        }
      };
      onAbort = () => { reject(new DOMException("Paylaşım iptal edildi.", "AbortError")); stop(); };
      bridge.addEventListener("message", onMessage);
      signal?.addEventListener("abort", onAbort, { once: true });
      bridge.postMessage({ type: "startSystemAudio", id });
    });
    return capture;
  } catch (error) { stop(); throw error; }
}
