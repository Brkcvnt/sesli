import { icon } from "./icons.js";

// Keep media controls and their handlers in one place; the dock forwards clicks.
export function workspaceLayout() {
  const $ = id => document.getElementById(id), shell = document.querySelector(".shell");
  const make = (tag, className, text) => {
    const element = document.createElement(tag); element.className = className;
    if (text) element.textContent = text;
    return element;
  };
  for (const [id, symbol, label] of [["rename", "shield", "Hesap ve güvenlik"], ["edit-profile", "user", "Profili düzenle"], ["open-audio-settings", "settings", "Uygulama ayarları"]]) {
    $(id).replaceChildren(icon(symbol)); $(id).setAttribute("aria-label", label); $(id).title = label;
  }
  $("rename").hidden = true; // Account controls remain available under Settings → Security.
  const search = document.querySelector(".chat-search");
  const searchButton = make("button", "search-toggle", "Ara");
  searchButton.type = "button"; searchButton.setAttribute("aria-label", "Mesajlarda ara");
  searchButton.setAttribute("aria-expanded", "false"); searchButton.setAttribute("aria-controls", "message-search");
  searchButton.onclick = () => {
    $("show-chat").click(); const open = !shell.classList.contains("search-open");
    shell.classList.toggle("search-open", open); searchButton.setAttribute("aria-expanded", String(open));
    if (open) $("message-search").focus();
  };
  document.querySelector(".topbar").append(search, searchButton);
  $("message-search").onkeydown = event => { if (event.key === "Escape") { shell.classList.remove("search-open"); searchButton.setAttribute("aria-expanded", "false"); searchButton.focus(); } };
  const count = make("span", "channel-count"); count.setAttribute("aria-label", "Kanaldaki kişi sayısı");
  $("room-title").after(count);
  const reconnect = make("div", "reconnect-strip", "Yeniden bağlanıyor…");
  reconnect.setAttribute("role", "status"); reconnect.hidden = true; shell.prepend(reconnect);
  const stage = make("section", "share-stage"); stage.setAttribute("aria-label", "Yayın sahnesi"); stage.hidden = true;
  stage.append($("screens")); document.querySelector(".topbar").after(stage);
  let focused = true, hadSharing = false;
  const focus = make("button", "stage-focus", "Sohbete dön"); focus.type = "button"; focus.hidden = true;
  focus.setAttribute("aria-controls", "screens");
  focus.onclick = () => { focused = !focused; refresh(); };
  document.querySelector(".topbar").append(focus);
  const dock = make("section", "call-dock"); dock.setAttribute("aria-label", "Ses kontrolleri"); dock.hidden = true;
  const heading = make("div", "call-dock-heading"), title = make("strong", ""), quality = make("span", "call-quality");
  heading.append(title, quality);
  const participants = make("div", "call-participants"); participants.setAttribute("aria-label", "Ses katılımcıları");
  const controls = make("div", "call-controls"), proxies = [];
  for (const [id, label, symbol] of [["mute", "Mikrofon", "microphone"], ["deafen", "Kulaklık", "headphones"], ["android-route", "Hoparlör", "speaker"], ["leave-voice", "Ayrıl", "hangup"]]) {
    const button = make("button", id === "leave-voice" ? "danger" : ""); button.type = "button";
    button.append(icon(symbol), make("span", "", label)); button.setAttribute("aria-label", label);
    button.onclick = () => $(id).click(); controls.append(button); proxies.push([id, button]);
  }
  dock.append(heading, participants, controls); shell.append(dock);
  const screenSettings = make("section", "settings-card"); screenSettings.id = "screen-settings";
  screenSettings.setAttribute("role", "tabpanel"); screenSettings.setAttribute("aria-labelledby", "screen-tab"); screenSettings.hidden = true;
  screenSettings.append(make("h3", "", "Ekran paylaşımı"), make("p", "muted-text", "Kalite ve kare hızı, bir sonraki yayında uygulanır."));
  const tabs = document.querySelector(".settings-tabs"); tabs.setAttribute("aria-orientation", "vertical");
  function tab(id, label, panel) {
    const button = make("button", "", label); button.id = id; button.type = "button";
    button.setAttribute("role", "tab"); button.setAttribute("aria-selected", "false"); button.setAttribute("aria-controls", panel); button.tabIndex = -1;
    tabs.insertBefore(button, $("account-tab"));
  }
  tab("screen-tab", "Ekran Paylaşımı", "screen-settings");
  tab("profile-tab", "Bildirimler / Profil", "profile-settings");
  const profile = make("section", "settings-card"); profile.id = "profile-settings"; profile.hidden = true;
  profile.setAttribute("role", "tabpanel"); profile.setAttribute("aria-labelledby", "profile-tab");
  profile.append(make("h3", "", "Bildirimler ve profil"), $("mention-notifications").closest("label"));
  const edit = make("button", "", "Profilini düzenle"); edit.type = "button";
  edit.onclick = () => { $("audio-dialog").close(); $("edit-profile").click(); }; profile.append(edit);
  $("account-tab").textContent = "Güvenlik";
  $("application-tab").textContent = "Güncellemeler";
  const updates = make("button", "", "Güncellemeleri kontrol et"); updates.type = "button";
  updates.onclick = () => { $("audio-dialog").close(); $("check-updates").click(); }; $("about-settings").append(updates);
  $("sound-settings").after(screenSettings, profile);
  const mirrors = [];
  function mirror(id, parent, labelText) {
    const original = $(id), label = make("label", "settings-control", labelText), control = original.cloneNode(true);
    control.id = "settings-" + id; label.htmlFor = control.id;
    control.onchange = () => {
      if (original.type === "checkbox") { if (control.checked !== original.checked) original.click(); }
      else { original.value = control.value; original.dispatchEvent(new Event("change", { bubbles: true })); }
    };
    original.addEventListener("change", () => { control.value = original.value; control.checked = original.checked; });
    mirrors.push([original, control]); parent.append(label, control); return control;
  }
  mirror("quality", screenSettings, "Çözünürlük"); mirror("fps", screenSettings, "Kare hızı");
  screenSettings.append(make("p", "muted-text", "Ses paylaşımını Ekran paylaş penceresinden seçebilirsin."));
  const noise = make("div", "settings-switch"); mirror("noise", noise, "RNNoise · Gürültü engelleme"); $("sound-settings").prepend(noise);
  const ptt = $("push-to-talk").closest("label"), pttRow = make("div", "settings-switch");
  ptt.before(pttRow); pttRow.append(ptt, $("push-key"));
  for (const id of ["input-volume", "output-volume"]) {
    const scale = make("div", "volume-scale"); scale.setAttribute("aria-hidden", "true");
    scale.append(...["0%", "100%", "200%"].map(value => make("span", "", value))); $(id).after(scale);
  }
  function refresh() {
    for (const [original, control] of mirrors) { control.value = original.value; control.checked = original.checked; control.disabled = original.disabled; }
    const connected = !$("leave-voice").hidden;
    const sharing = [...$("screens").children].some(card => !card.hidden && (card.id === "local-screen" || card.classList.contains("watching")));
    if (sharing && !hadSharing) focused = true;
    hadSharing = sharing;
    const mobileVoice = matchMedia("(max-width: 760px)").matches && shell.dataset.mobilePane === "voice";
    if (mobileVoice && stage.parentElement !== $("voice-panel")) $("voice-panel").prepend(stage);
    else if (!mobileVoice && stage.parentElement !== $("conversation-panel")) document.querySelector(".topbar").after(stage);
    shell.classList.toggle("voice-connected", connected); shell.classList.toggle("stage-view", sharing && focused);
    const available = [...$("screens").children].some(card => !card.hidden);
    stage.classList.toggle("share-invitations", !sharing);
    stage.hidden = !available || (sharing && !focused); dock.hidden = !connected;
    focus.hidden = !sharing; focus.textContent = focused ? "Sohbete dön" : "Yayına dön"; focus.setAttribute("aria-expanded", String(sharing && focused));
    count.textContent = $("member-count").textContent + " kişi";
    title.textContent = $("voice-title").textContent;
    quality.textContent = $("quality").value + "p" + $("fps").value;
    reconnect.hidden = $("connection").textContent !== "Yeniden bağlanıyor…";
    for (const [id, button] of proxies) {
      const original = $(id); button.hidden = id === "android-route" && original.hidden;
      button.disabled = original.disabled;
      if (original.hasAttribute("aria-pressed")) button.setAttribute("aria-pressed", original.getAttribute("aria-pressed"));
      button.title = original.getAttribute("aria-label") || original.textContent;
      button.setAttribute("aria-label", button.title);
      if (id === "mute" || id === "deafen") {
        const pressed = original.getAttribute("aria-pressed") === "true";
        const symbol = id === "mute" ? (pressed ? "mic-off" : "microphone") : (pressed ? "headphones-off" : "headphones");
        button.querySelector("svg").replaceWith(icon(symbol));
      }
    }
    const rows = [...$("voice-people").querySelectorAll(".voice-person")];
    const signature = rows.map(row => row.querySelector(".person-name").textContent + row.querySelector(".avatar").innerHTML).join("|");
    if (participants.dataset.members !== signature) {
      participants.dataset.members = signature;
      participants.replaceChildren(...rows.map(row => {
        const item = make("button", "call-participant"); item.type = "button";
        const name = row.querySelector(".person-name"); item.title = name.textContent; item.setAttribute("aria-label", name.getAttribute("aria-label"));
        item.append(row.querySelector(".avatar").cloneNode(true), make("span", "", name.textContent)); item.onclick = () => {
          const current = [...$("voice-people").querySelectorAll(".person-name")].find(button => button.dataset.speaker === name.dataset.speaker);
          current?.click();
        };
        return item;
      }));
    }
    [...participants.children].forEach((item, index) => item.classList.toggle("is-speaking", rows[index].querySelector(".person-name").classList.contains("is-speaking")));
  }
  const observer = new MutationObserver(refresh);
  observer.observe(shell, { attributes: true, attributeFilter: ["data-mobile-pane"] });
  for (const id of ["screens", "voice-people", "connection", "voice-title", "member-count", "mute", "deafen", "android-route", "leave-voice", "share-audio"])
    observer.observe($(id), { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "aria-pressed", "disabled"] });
  for (const id of ["quality", "fps"]) $(id).addEventListener("change", refresh);
  matchMedia("(max-width: 760px)").addEventListener("change", refresh);
  $("open-audio-settings").addEventListener("click", refresh);
  refresh();
  return {
    preview(track) {
      $("local-screen")?.remove();
      if (!track) return;
      const card = make("section", "screen-card"); card.id = "local-screen";
      const heading = make("div", "screen-heading", "Senin ekranın"), video = document.createElement("video");
      video.autoplay = true; video.muted = true; video.playsInline = true; video.srcObject = new MediaStream([track]);
      card.append(heading, video); $("screens").prepend(card);
      video.play().catch(() => {});
    },
  };
}
