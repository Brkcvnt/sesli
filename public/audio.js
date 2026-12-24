export async function createMicrophone(enabled, signal, options = {}) {
  let context, processor, source, destination, input, gain, analyser, silent;
  const constraints = deviceId => ({ audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: true, noiseSuppression: !processor && enabled, autoGainControl: false, channelCount: 1 }, video: false });
  function stop() {
    signal?.removeEventListener("abort", stop);
    input?.getTracks().forEach(track => track.stop()); destination?.stream.getTracks().forEach(track => track.stop());
    source?.disconnect(); processor?.destroy(); processor?.disconnect(); gain?.disconnect(); analyser?.disconnect(); silent?.disconnect();
    if (context && context.state !== "closed") context.close().catch(() => {});
  }
  signal?.addEventListener("abort", stop, { once: true });
  try {
    context = new AudioContext({ sampleRate: 48000 }); await context.resume();
    let deviceFallback = false;
    try { input = await navigator.mediaDevices.getUserMedia(constraints(options.inputId)); }
    catch (error) {
      if (!options.inputId || !["NotFoundError", "OverconstrainedError"].includes(error.name)) throw error;
      input = await navigator.mediaDevices.getUserMedia(constraints("")); deviceFallback = true;
    }
    if (signal?.aborted) throw new DOMException("Mikrofon isteği iptal edildi.", "AbortError");
    source = context.createMediaStreamSource(input); destination = context.createMediaStreamDestination(); destination.channelCount = 1;
    gain = context.createGain(); gain.gain.value = Number.isFinite(options.inputVolume) ? Math.max(0, Math.min(2, options.inputVolume)) : 1;
    analyser = context.createAnalyser(); analyser.fftSize = 512;
    gain.connect(analyser).connect(destination);
    silent = context.createGain(); silent.gain.value = 0;
    analyser.connect(silent).connect(context.destination);
    try {
      const { loadRnnoise, RnnoiseWorkletNode } = await import("/audio-vendor/index.js");
      const [wasmBinary] = await Promise.all([
        loadRnnoise({ url: "/audio-vendor/rnnoise.wasm", simdUrl: "/audio-vendor/rnnoise_simd.wasm" }, { signal }),
        context.audioWorklet.addModule("/audio-vendor/rnnoise/workletProcessor.js"),
      ]);
      processor = new RnnoiseWorkletNode(context, { maxChannels: 1, wasmBinary });
      processor.channelCount = 1; processor.channelCountMode = "explicit"; processor.connect(gain);
      await input.getAudioTracks()[0].applyConstraints({ noiseSuppression: false });
    } catch (error) {
      processor?.destroy(); processor?.disconnect(); processor = null;
      if (signal?.aborted) throw error;
    }
    source.connect(enabled && processor ? processor : gain);
    return {
      get input() { return input; }, stream: destination.stream, processor, analyser, enhanced: !!processor, deviceFallback,
      volume(value) { gain.gain.value = Math.max(0, Math.min(2, value)); },
      async device(id) {
        const replacement = await navigator.mediaDevices.getUserMedia(constraints(id));
        if (signal?.aborted || context.state === "closed") { replacement.getTracks().forEach(track => track.stop()); throw new DOMException("Mikrofon kapandı.", "AbortError"); }
        let next;
        try {
          replacement.getAudioTracks()[0].enabled = input.getAudioTracks()[0].enabled;
          next = context.createMediaStreamSource(replacement); next.connect(enabled && processor ? processor : gain);
        } catch (error) { replacement.getTracks().forEach(track => track.stop()); throw error; }
        source.disconnect(); input.getTracks().forEach(track => track.stop()); source = next; input = replacement;
      },
      async setNoiseSuppression(on) {
        await input.getAudioTracks()[0].applyConstraints({ noiseSuppression: !processor && on });
        enabled = on;
        source.disconnect(); source.connect(on && processor ? processor : gain);
      },
      stop,
    };
  } catch (error) { stop(); throw error; }
}
