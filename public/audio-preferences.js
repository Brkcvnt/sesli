export function audioPreferences(username) {
  const key = "sesli:audio:" + username;
  let stored;
  try { stored = JSON.parse(localStorage.getItem(key) || "{}"); } catch {}
  const level = value => Number.isFinite(value) ? Math.max(0, Math.min(2, value)) : 1;
  const value = {
    inputId: typeof stored?.inputId === "string" ? stored.inputId : "",
    outputId: typeof stored?.outputId === "string" ? stored.outputId : "",
    inputVolume: level(stored?.inputVolume), outputVolume: level(stored?.outputVolume),
    pushToTalk: stored?.pushToTalk === true,
    pushKey: typeof stored?.pushKey === "string" && /^(?:Key[A-Z]|Digit[0-9]|Space|F[1-9]|F1[0-2])$/.test(stored.pushKey) ? stored.pushKey : "Space",
    notifications: stored?.notifications === true,
    people: Object.create(null),
  };
  for (const [name, person] of Object.entries(stored?.people || {}))
    value.people[name] = { volume: level(person?.volume), muted: person?.muted === true, deafened: person?.deafened === true };
  const save = () => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Özel gezinmede ayar bu oturumda korunur. */ } };
  const person = name => value.people[name] ||= { volume: 1, muted: false, deafened: false };
  return { value, save, person };
}

export function audioRouter(preferences, onSpeaking) {
  let context, output, master, destination, deafened = false;
  const sources = new Map();
  async function ready() {
    if (!context) {
      context = new AudioContext(); master = context.createGain(); destination = context.createMediaStreamDestination();
      master.connect(destination);
      output = document.createElement("audio"); output.className = "voice-output"; output.autoplay = true;
      output.srcObject = destination.stream; document.body.append(output);
      if (preferences.value.outputId && output.setSinkId) await output.setSinkId(preferences.value.outputId).catch(() => { preferences.value.outputId = ""; preferences.save(); });
    }
    await context.resume();
  }
  function refresh() {
    if (master) master.gain.value = deafened ? 0 : preferences.value.outputVolume;
    for (const source of sources.values()) {
      const person = preferences.person(source.name);
      source.gain.gain.value = source.enabled && !person.muted && !person.deafened && !(source.kind === "voice" && source.serverMuted) ? person.volume * source.volume : 0;
    }
  }
  function remove(id) {
    for (const [key, source] of sources) if (key.startsWith(id + ":")) { source.input.disconnect(); source.gain.disconnect(); source.analyser?.disconnect(); onSpeaking(source.name, false); sources.delete(key); }
  }
  const timer = setInterval(() => {
    for (const source of sources.values()) if (source.analyser) {
      source.analyser.getFloatTimeDomainData(source.samples);
      const rms = Math.sqrt(source.samples.reduce((sum, sample) => sum + sample * sample, 0) / source.samples.length);
      onSpeaking(source.name, rms > 0.025 && !source.serverMuted && source.enabled);
    }
  }, 100);
  return {
    async attach(id, name, stream, kind, enabled = true) {
      await ready();
      const key = id + ":" + kind, previous = sources.get(key);
      if (previous) { previous.input.disconnect(); previous.gain.disconnect(); previous.analyser?.disconnect(); }
      const input = context.createMediaStreamSource(stream), gain = context.createGain();
      let analyser;
      if (kind === "voice") { analyser = context.createAnalyser(); analyser.fftSize = 512; input.connect(analyser).connect(gain); }
      else input.connect(gain);
      gain.connect(master);
      sources.set(key, { name, kind, input, gain, analyser, samples: new Float32Array(512), enabled, volume: 1, serverMuted: false });
      refresh();
      // Keep the gain graph attached even when autoplay waits for a user gesture.
      await output.play();
    },
    update(id, kind, values) { const source = sources.get(id + ":" + kind); if (source) Object.assign(source, values); refresh(); },
    deafen(on) { deafened = on; refresh(); },
    refresh, remove,
    async output(id) {
      await ready();
      if (!output.setSinkId) throw Error("Bu cihazda çıkış seçimi desteklenmiyor. Android’de Ses çıkışını seç düğmesini kullan.");
      await output.setSinkId(id || "default");
    },
    async resume() { if (context) { await context.resume(); await output.play(); } },
    stop() { for (const key of [...sources.keys()]) remove(key.split(":")[0]); output?.pause(); },
    close() { clearInterval(timer); this.stop(); output?.remove(); context?.close(); },
  };
}
