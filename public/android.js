let port, active = false;
export function androidUpdate() { port?.postMessage("install-update"); }
export function androidCommand(command) {
  if (!port) throw Error("Android bağlantısı hazır değil.");
  port.postMessage(JSON.stringify(command));
}
export function androidVoice(on) {
  active = on;
  port?.postMessage(on ? "voice-on" : "voice-off");
}
window.addEventListener("message", (event) => {
  if ((event.source !== null && event.source !== window) || event.data !== "sesli-android" || !event.ports[0] || port) return;
  port = event.ports[0];
  port.onmessage = ({ data }) => {
    if (typeof data === "string" && data.startsWith("{")) {
      try {
        const value = JSON.parse(data);
        if (value.type === "client-info") {
          window.sesliClient = { platform: "android", version: value.version };
          window.sesliAndroidScreen = value.screen === true;
          if (window.sesliAndroidScreen) {
            const note = document.getElementById("share-audio-note");
            if (note) note.textContent = "Android ekran iznini onayla. Ekran sesi Android 10+ ve sesi paylaşmaya izin veren oyun/medya uygulamalarında kullanılabilir; görüşme sesi yayına alınmaz.";
          }
          window.dispatchEvent(new Event("sesli-client-ready"));
        } else if (value.type === "update-status") window.dispatchEvent(new CustomEvent("sesli-update-status", { detail: value }));
        else if (value.type?.startsWith("screen-")) window.dispatchEvent(new CustomEvent("sesli-android-screen", { detail: value }));
      } catch {}
      return;
    }
    if (typeof data === "string") window.dispatchEvent(new CustomEvent("sesli-native-error", { detail: data }));
  };
  const button = document.getElementById("android-route");
  if (button) { button.hidden = false; button.onclick = () => port.postMessage("audio-route"); }
  androidVoice(active);
  port.postMessage("client-info");
});
