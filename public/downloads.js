const device = `${navigator.userAgentData?.platform || navigator.platform} ${navigator.userAgent}`.toLowerCase();
const platform = device.includes("android") ? "android" : device.includes("win") ? "windows" : device.includes("linux") ? "linux" : null;
const card = platform && document.querySelector(`[data-platform="${platform}"]`);
if (card) {
  const first = document.querySelector(".download-option");
  if (card !== first) first.before(card);
  card.classList.add("recommended");
  card.querySelector(".recommended-label").hidden = false;
  card.querySelector("[data-default]").classList.add("primary");
  document.getElementById("device-hint").textContent = `${card.querySelector("h2").textContent} paketlerini senin için öne çıkardık. Diğer paketleri de aşağıdan seçebilirsin.`;
}
