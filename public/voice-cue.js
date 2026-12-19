let context;
export function voiceCue(joined) {
  try {
    context ||= new AudioContext();
    context.resume().then(() => {
      const start = context.currentTime;
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      oscillator.frequency.setValueAtTime(joined ? 440 : 660, start);
      oscillator.frequency.linearRampToValueAtTime(joined ? 660 : 330, start + .12);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(.04, start + .01);
      volume.gain.exponentialRampToValueAtTime(.001, start + .16);
      oscillator.connect(volume).connect(context.destination);
      oscillator.start(start); oscillator.stop(start + .18);
      oscillator.onended = () => { oscillator.disconnect(); volume.disconnect(); };
    }).catch(() => {});
  } catch { /* Ses kilitliyse görsel kanal durumu kullanılmaya devam eder. */ }
}
