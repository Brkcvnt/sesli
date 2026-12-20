let port, active = false;
export function androidVoice(on) {
  active = on;
  port?.postMessage(on ? "voice-on" : "voice-off");
}
window.addEventListener("message", (event) => {
  if ((event.source !== null && event.source !== window) || event.data !== "sesli-android" || !event.ports[0] || port) return;
  port = event.ports[0];
  port.onmessage = ({ data }) => {
    if (typeof data === "string") window.dispatchEvent(new CustomEvent("sesli-native-error", { detail: data }));
  };
  const button = document.getElementById("android-route");
  if (button) { button.hidden = false; button.onclick = () => port.postMessage("audio-route"); }
  androidVoice(active);
});
