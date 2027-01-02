import { androidUpdate } from "./android.js";
const el = id => document.getElementById(id);
let checking = false, release, client;
export function newerVersion(next, current) {
  if (![next, current].every(v => typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v))) return false;
  const a = next.split(".").map(Number), b = current.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
function show() { if (!el("updates-dialog").open) el("updates-dialog").showModal(); }
async function check(manual = false) {
  if (checking) return;
  client = window.sesliClient;
  if (!manual && client?.autoCheckUpdates === false) return;
  if (!client) {
    if (manual) { el("updates-status").textContent = "Web sürümü sunucudan güncellenir. Eski masaüstü/APK istemcisini yeni güncelleme özelliği için bir kez indirme sayfasından kurmalısın."; show(); }
    return;
  }
  checking = true;
  el("install-update").hidden = true;
  el("install-update").disabled = false;
  el("close-updates").textContent = "Daha sonra";
  el("updates-warning").hidden = true;
  if (manual) { el("updates-status").textContent = "Güncellemeler kontrol ediliyor…"; show(); }
  try {
    const response = await fetch("/api/updates", { signal: AbortSignal.timeout(10000) });
    const value = await response.json();
    if (!response.ok) throw Error(value.error || "Güncelleme kontrol edilemedi.");
    release = value;
    const newer = newerVersion(value.version, client.version);
    const available = newer && value.assets?.[client.platform];
    el("updates-status").textContent = available ? `Yeni sürüm hazır: ${value.version}. Kurulu sürüm: ${client.version}.` : newer ? "Yeni sürümün bu platform paketi henüz hazır değil." : `Uygulaman güncel (${client.version}).`;
    el("install-update").hidden = !available;
    el("updates-warning").hidden = !available;
    if (manual || available) show();
  } catch { if (manual) el("updates-status").textContent = "Güncelleme kontrol edilemedi. Bağlantını kontrol edip tekrar dene."; }
  finally { checking = false; }
}
el("check-updates").onclick = () => check(true);
el("close-updates").onclick = () => el("updates-dialog").close();
el("install-update").onclick = async () => {
  if (!release || !newerVersion(release.version, client?.version)) return;
  el("install-update").disabled = true;
  el("close-updates").textContent = "Gizle";
  el("updates-status").textContent = "Paket indiriliyor ve doğrulanıyor…";
  try {
    if (client.platform === "android") androidUpdate();
    else if (window.sesliUpdater) await window.sesliUpdater.install();
    else if (window.chrome?.webview) window.chrome.webview.postMessage({ type: "installUpdate" });
    else throw Error("Bu istemci uygulama içi kurulumu desteklemiyor.");
  } catch (error) { el("updates-status").textContent = error.message; el("install-update").disabled = false; }
};
function status(value) {
  if (typeof value?.message !== "string") return;
  el("updates-status").textContent = value.message;
  if (value.error || value.done) { el("install-update").disabled = false; el("close-updates").textContent = "Daha sonra"; }
}
window.addEventListener("sesli-update-status", event => status(event.detail));
window.chrome?.webview?.addEventListener("message", ({ data }) => { if (data.type === "update-status") status(data); });
window.sesliUpdater?.onStatus(status);
window.addEventListener("sesli-client-ready", () => check());
check();
