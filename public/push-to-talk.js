export function pushToTalk(preferences, changed, target = window) {
  let held = false, recording = false;
  const value = preferences.value;
  const button = document.getElementById("push-key"), toggle = document.getElementById("push-to-talk");
  const redraw = () => { toggle.checked = value.pushToTalk; button.textContent = recording ? "Bir tuşa bas…" : "Tuş: " + value.pushKey; };
  const release = () => { held = false; changed(); };
  toggle.onchange = () => { value.pushToTalk = toggle.checked; preferences.save(); release(); };
  button.onclick = () => { recording = true; release(); redraw(); };
  target.addEventListener("keydown", event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (recording) {
      event.preventDefault();
      if (event.code === "Escape") recording = false;
      else if (/^(?:Key[A-Z]|Digit[0-9]|Space|F[1-9]|F1[0-2])$/.test(event.code)) { value.pushKey = event.code; preferences.save(); recording = false; }
      redraw(); return;
    }
    if (!value.pushToTalk || event.code !== value.pushKey || event.target?.closest?.("input,textarea,select,[contenteditable=true]")) return;
    event.preventDefault(); if (!held) { held = true; changed(); }
  });
  target.addEventListener("keyup", event => { if (event.code === value.pushKey) release(); });
  target.addEventListener("blur", release);
  document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
  document.getElementById("audio-dialog").addEventListener("close", () => { recording = false; release(); redraw(); });
  redraw();
  return { get open() { return !value.pushToTalk || held; } };
}
