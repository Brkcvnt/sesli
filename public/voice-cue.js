let context;
const clips = new Map();
export function voiceCue(joined) {
  try {
    context ||= new AudioContext();
    const url = joined ? "/sounds/voice-join.wav" : "/sounds/voice-leave.wav";
    if (!clips.has(url)) clips.set(url, fetch(url).then(response => {
      if (!response.ok) throw Error("Bildirim sesi yüklenemedi.");
      return response.arrayBuffer();
    }).then(bytes => context.decodeAudioData(bytes)));
    Promise.all([context.resume(), clips.get(url)]).then(([, buffer]) => {
      const source = context.createBufferSource(), volume = context.createGain();
      source.buffer = buffer; volume.gain.value = .18;
      source.connect(volume).connect(context.destination);
      source.onended = () => { source.disconnect(); volume.disconnect(); };
      source.start();
    }).catch(() => {});
  } catch { /* Ses kilitliyse görsel kanal durumu kullanılmaya devam eder. */ }
}
