export async function createMicrophone(enabled, signal) {
  let context;
  let processor;
  let source;
  let destination;
  let input;
  function stop() {
    signal?.removeEventListener("abort", stop);
    input?.getTracks().forEach((track) => track.stop());
    destination?.stream.getTracks().forEach((track) => track.stop());
    source?.disconnect();
    processor?.destroy();
    processor?.disconnect();
    if (context && context.state !== "closed") context.close().catch(() => {});
  }
  signal?.addEventListener("abort", stop, { once: true });
  try {
    if (window.AudioContext && window.AudioWorkletNode) {
      context = new AudioContext({ sampleRate: 48000 });
      await context.resume();
    }
  } catch {
    await context?.close();
    context = null;
  }
  try {
    input = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: enabled, autoGainControl: false, channelCount: 1 },
      video: false,
    });
    if (signal?.aborted) throw new DOMException("Mikrofon isteği iptal edildi.", "AbortError");
  } catch (error) {
    stop();
    throw error;
  }
  try {
    if (context?.audioWorklet) {
      const { loadRnnoise, RnnoiseWorkletNode } = await import("/audio-vendor/index.js");
      const [wasmBinary] = await Promise.all([
        loadRnnoise({ url: "/audio-vendor/rnnoise.wasm", simdUrl: "/audio-vendor/rnnoise_simd.wasm" }, { signal }),
        context.audioWorklet.addModule("/audio-vendor/rnnoise/workletProcessor.js"),
      ]);
      processor = new RnnoiseWorkletNode(context, { maxChannels: 1, wasmBinary });
      processor.channelCount = 1;
      processor.channelCountMode = "explicit";
      source = context.createMediaStreamSource(input);
      destination = context.createMediaStreamDestination();
      destination.channelCount = 1;
      processor.connect(destination);
      await input.getAudioTracks()[0].applyConstraints({ noiseSuppression: false });
      source.connect(enabled ? processor : destination);
    }
  } catch {
    processor?.destroy();
    source?.disconnect();
    destination?.stream.getTracks().forEach((track) => track.stop());
    await context?.close();
    processor = null;
    destination = null;
    context = null;
  }
  return {
    input,
    stream: destination?.stream || input,
    processor,
    enhanced: !!processor,
    async setNoiseSuppression(on) {
      await input.getAudioTracks()[0].applyConstraints({ noiseSuppression: !processor && on });
      if (processor) {
        source.disconnect();
        source.connect(on ? processor : destination);
      }
    },
    stop,
  };
}
