let voiceRoom = "salon",
  admin = false;
import { authenticate } from "./account.js";
import { mobilePane } from "./navigation.js";
import { createMicrophone } from "./audio.js";
import { startSystemAudio } from "./native-audio.js";
import { voiceCue } from "./voice-cue.js";
import { androidVoice } from "./android.js";
import { startAndroidScreen } from "./android-screen.js";
import { audioPreferences, audioRouter } from "./audio-preferences.js";
import { audioSettings } from "./audio-settings.js";
import { userMenu } from "./user-menu.js";
import { channelGroup, editChannel } from "./channels.js";
import { icon } from "./icons.js";
import "./updates.js";
const username = await authenticate();
const $ = (id) => document.getElementById(id);
const socket = io({ autoConnect: false, transports: ["websocket"] });
document.addEventListener("click", event => event.target.closest("[data-close-dialog]")?.closest("dialog")?.close());
let serverId = "community";
let me,
  room = "lounge",
  state = { servers: [], rooms: [], users: [] },
  stream,
  microphone,
  microphoneRequest,
  muted = false,
  deafened = false,
  generation = 0;
const peers = new Map();
const audioPrefs = audioPreferences(username);
const speaking = (name, on) => document.querySelectorAll("[data-speaker]").forEach(element => { if (element.dataset.speaker === name) element.classList.toggle("is-speaking", on); });
const router = audioRouter(audioPrefs, speaking);
audioSettings(audioPrefs, router, () => microphone, () => $("noise").checked);
setInterval(() => {
  if (!microphone?.analyser) return speaking(username, false);
  const samples = new Float32Array(microphone.analyser.fftSize); microphone.analyser.getFloatTimeDomainData(samples);
  speaking(username, !muted && Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length) > 0.025);
}, 100);
function applyAudio() {
  const self = state.users.find(user => user.id === me);
  const disabled = muted || self?.serverMuted || self?.serverDeafened;
  $("mute").disabled = !!(self?.serverMuted || self?.serverDeafened);
  $("moderation-status").textContent = self?.serverDeafened ? "Bu sunucuda sağırlaştırıldın. Ses bağlantın yönetici izniyle yeniden açılır." : self?.serverMuted ? "Bu sunucuda mikrofonun yönetici tarafından susturuldu." : "";
  stream?.getAudioTracks().forEach(track => track.enabled = !disabled);
  microphone?.input.getAudioTracks().forEach(track => track.enabled = !disabled);
  router.deafen(deafened || self?.serverDeafened);
  for (const [id, peer] of peers) {
    const user = state.users.find(user => user.id === id);
    router.update(id, "voice", { serverMuted: !!user?.serverMuted });
    const track = audioPrefs.person(user?.name || "").deafened || self?.serverMuted || self?.serverDeafened ? null : stream?.getAudioTracks()[0] || null;
    if (peer.micSender && peer.micSender.track !== track) peer.micSender.replaceTrack(track).catch(() => {});
    const screenTrack = screenAudioFor(id);
    if (peer.screenSender && peer.screenSender.track !== screenTrack) peer.screenSender.replaceTrack(screenTrack).catch(() => {});
  }
  router.refresh();
}
function screenAudioFor(id) { return audioPrefs.person(state.users.find(user => user.id === id)?.name || "").deafened ? null : displayAudio || null; }
let readingStats = false;
setInterval(async () => {
  if (readingStats) return;
  if (!peers.size) { $("network-status").textContent = ""; return; }
  readingStats = true;
  try {
    let rtt = 0, received = 0, lost = 0;
    for (const { pc } of peers.values()) {
      if (pc.connectionState !== "connected") continue;
      const reports = await pc.getStats();
      for (const report of reports.values()) {
        if (report.type === "candidate-pair" && report.state === "succeeded" && report.nominated)
          rtt = Math.max(rtt, report.currentRoundTripTime || 0);
        if (report.type === "inbound-rtp") { received += report.packetsReceived || 0; lost += Math.max(0, report.packetsLost || 0); }
      }
    }
    $("network-status").textContent = `Ping ${Math.round(rtt * 1000)} ms · Toplam paket kaybı %${(100 * lost / Math.max(1, received + lost)).toFixed(1)}`;
  } catch { $("network-status").textContent = "Bağlantı ölçümü alınamadı."; }
  finally { readingStats = false; }
}, 3000);
let socialState = { friends: [], incoming: [], outgoing: [], invitations: [] };
let directRecipient;
function addDirectMessage(message) {
  const row = node("p", "");
  row.append(node("strong", "", message.sender + ": "), document.createTextNode(message.body));
  $("dm-messages").append(row);
  while ($("dm-messages").children.length > 100) $("dm-messages").firstChild.remove();
  $("dm-messages").scrollTop = $("dm-messages").scrollHeight;
}
async function openDirectMessage(name) {
  directRecipient = name;
  $("dm-title").textContent = name;
  $("dm-messages").replaceChildren();
  $("dm-error").textContent = "";
  $("dm-dialog").showModal();
  try {
    const result = await socket.timeout(5000).emitWithAck("directMessage", { name });
    if (directRecipient !== name) return;
    if (result.error) throw Error(result.error);
    result.messages.forEach(addDirectMessage);
  } catch (error) { $("dm-error").textContent = error.message; }
}
$("dm-close").onclick = () => { directRecipient = null; $("dm-dialog").close(); };
$("dm-form").onsubmit = async (event) => {
  event.preventDefault();
  event.submitter.disabled = true;
  const body = $("dm-input").value;
  try {
    const result = await socket.timeout(5000).emitWithAck("directMessage", { name: directRecipient, body });
    if (result.error) throw Error(result.error);
    if ($("dm-input").value === body) $("dm-input").value = "";
  } catch (error) { $("dm-error").textContent = error.message; }
  finally { event.submitter.disabled = false; }
};
socket.on("directMessage", (message) => {
  const other = message.sender === username ? message.recipient : message.sender;
  if ($("dm-dialog").open && directRecipient === other) addDirectMessage(message);
  else if (message.sender !== username) toast(message.sender + " sana özel mesaj gönderdi.");
});
let renderedServers, renderedServerId;
$("manage-roles").onclick = () => { $("roles-error").textContent = ""; $("roles-dialog").showModal(); };
$("manage-bans").onclick = async () => {
  try {
    const result = await socket.timeout(5000).emitWithAck("serverBans", null);
    if (result.error) throw Error(result.error);
    if (result.server !== serverId) return;
    $("bans-list").replaceChildren(); $("bans-error").textContent = "";
    for (const name of result.names) {
      const row = node("div", "ban-row", name), remove = node("button", "", "Yasağı kaldır");
      remove.onclick = async () => {
        remove.disabled = true;
        try {
          const value = await socket.timeout(5000).emitWithAck("moderate", { server: result.server, name, action: "unban" });
          if (value.error) throw Error(value.error); row.remove();
        } catch (error) { $("bans-error").textContent = error.message; remove.disabled = false; }
      };
      row.append(remove); $("bans-list").append(row);
    }
    if (!result.names.length) $("bans-list").textContent = "Bu sunucuda yasaklı kullanıcı yok.";
    $("bans-dialog").showModal();
  } catch (error) { toast(error.message); }
};
$("close-roles").onclick = () => $("roles-dialog").close();
$("roles-form").onsubmit = async (event) => {
  event.preventDefault(); event.submitter.disabled = true;
  try {
    const result = await socket.timeout(5000).emitWithAck("serverRole", { name: $("role-name").value, role: $("role-value").value });
    if (result.error) throw Error(result.error);
    $("roles-dialog").close();
  } catch (error) { $("roles-error").textContent = error.message; }
  finally { event.submitter.disabled = false; }
};
let config;
let configUntil = 0;
function getConfig() {
  if (!config || Date.now() >= configUntil) {
    configUntil = Date.now() + 4 * 60000;
    config = fetch("/api/config").then(async (response) => {
      const value = await response.json();
      if (!response.ok) throw Error(value.error || "Bağlantı ayarları alınamadı.");
      $("app-version").textContent = "v" + value.version;
      return value;
    }).catch((error) => { config = null; throw error; });
  }
  return config;
}
getConfig().catch(() => {});
const toast = (text) => {
  $("toast").textContent = text;
  $("toast").style.display = "block";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($("toast").style.display = "none"), 3500);
};
const initials = (name) => name.slice(0, 2).toLocaleUpperCase("tr");
window.addEventListener("sesli-native-error", (event) => toast(event.detail));
function node(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
function avatar(name) {
  const el = node("div", "avatar", initials(name));
  const user = state.users.find((u) => u.name === name);
  if (user?.serverAvatar || user?.avatar) {
    const image = node("img"); image.alt = ""; image.src = user.serverAvatar || user.avatar;
    el.replaceChildren(image);
  }
  if (user?.status) el.dataset.status = user.status;
  return el;
}
let profileAvatar = "";
$("edit-profile").onclick = async () => {
  try {
    const value = await socket.timeout(5000).emitWithAck("profile", null);
    if (value.error) throw Error(value.error);
    profileAvatar = value.avatar; $("profile-status").value = value.status;
    $("profile-avatar").value = ""; $("profile-error").textContent = "";
    $("profile-dialog").showModal();
  } catch { toast("Profil açılamadı."); }
};
$("remove-avatar").onclick = () => { profileAvatar = ""; $("profile-avatar").value = ""; };
$("close-profile").onclick = () => $("profile-dialog").close();
$("profile-form").onsubmit = async (event) => {
  event.preventDefault(); event.submitter.disabled = true;
  try {
    const file = $("profile-avatar").files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) throw Error("Avatar en fazla 5 MB olmalı.");
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
      const size = Math.min(bitmap.width, bitmap.height);
      canvas.getContext("2d").drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 128, 128); bitmap.close();
      profileAvatar = canvas.toDataURL("image/png");
    }
    const value = await socket.timeout(5000).emitWithAck("profile", { avatar: profileAvatar, status: $("profile-status").value });
    if (value.error) throw Error(value.error);
    $("profile-dialog").close();
  } catch (error) { $("profile-error").textContent = error.message; }
  finally { event.submitter.disabled = false; }
};
function showChat(chat) {
  mobilePane("chat");
  $("friends-view").hidden = true;
  $("show-friends").setAttribute("aria-pressed", "false");
  $("chat-view").hidden = !chat;
  $("people-view").hidden = chat;
  $("show-chat").setAttribute("aria-pressed", String(chat));
  $("show-people").setAttribute("aria-pressed", String(!chat));
}
$("show-chat").onclick = () => showChat(true);
$("show-people").onclick = () => showChat(false);
$("people-search").oninput = render;
$("show-friends").onclick = () => {
  mobilePane("chat");
  $("friends-view").hidden = false;
  $("people-view").hidden = true;
  $("chat-view").hidden = true;
  $("show-people").setAttribute("aria-pressed", "false");
  $("show-chat").setAttribute("aria-pressed", "false");
  $("show-friends").setAttribute("aria-pressed", "true");
};
async function socialAction(event, request, message) {
  try {
    const result = await socket.timeout(5000).emitWithAck(event, request);
    if (result.error) throw Error(result.error);
    $("friend-feedback").textContent = message;
    return result;
  } catch (error) {
    $("friend-feedback").textContent = error.message || "İşlem tamamlanamadı.";
    return null;
  }
}
$("friend-form").onsubmit = async (event) => {
  event.preventDefault();
  event.submitter.disabled = true;
  const result = await socialAction("friend", { action: "request", name: $("friend-name").value }, "Arkadaşlık isteği gönderildi.");
  if (result) $("friend-form").reset();
  event.submitter.disabled = false;
};
function renderFriends() {
  const count = socialState.incoming.length + socialState.invitations.length;
  $("friend-badge").textContent = count;
  $("friend-badge").hidden = !count;
  for (const [id, rows] of [["friend-list", socialState.friends], ["friend-incoming", socialState.incoming],
    ["friend-outgoing", socialState.outgoing], ["friend-invitations", socialState.invitations], ["friend-blocked", socialState.blocked || []]]) {
    const container = $(id);
    container.replaceChildren();
    for (const person of rows) {
      const row = node("div", "friend-row");
      const label = node("div", "user-label");
      label.append(node("strong", "", person.name));
      if (id === "friend-list") label.append(node("small", "", person.online ? "Çevrim içi" : "Çevrim dışı"));
      if (id === "friend-invitations") label.append(node("small", "", person.sender + " seni davet etti"));
      row.append(avatar(person.name), label);
      const actions = node("div", "friend-actions");
      function button(text, handler) {
        const control = node("button", "", text);
        control.onclick = async () => {
          control.disabled = true;
          try { await handler(); } finally { control.disabled = false; }
        };
        actions.append(control);
        return control;
      }
      if (id === "friend-list") {
        button("Mesaj", () => openDirectMessage(person.name));
        button("Engelle", () => socialAction("friend", { action: "block", name: person.name }, "Kullanıcı engellendi."));
        const invite = button("Sunucuya davet et", () => socialAction("inviteFriend", { name: person.name, server: serverId }, "Sunucu daveti gönderildi."));
        invite.disabled = serverId === "community";
        if (invite.disabled) invite.title = "Davet için kendi sunucularından birini seç.";
        button("Kaldır", () => {
          if (confirm(person.name + " arkadaşlarından çıkarılsın mı?"))
            return socialAction("friend", { action: "remove", name: person.name }, "Arkadaş kaldırıldı.");
        });
      } else if (id === "friend-blocked") {
        button("Engeli kaldır", () => socialAction("friend", { action: "unblock", name: person.name }, "Engel kaldırıldı."));
      } else if (id === "friend-invitations") {
        button("Katıl", async () => {
          const result = await socialAction("answerInvite", { id: person.id, accept: true }, "Sunucuya katıldın.");
          if (result?.id) await selectServer(result.id);
        });
        button("Reddet", () => socialAction("answerInvite", { id: person.id, accept: false }, "Davet reddedildi."));
      } else {
        if (id === "friend-incoming") button("Kabul et", () => socialAction("friend", { action: "accept", name: person.name }, "Arkadaşlık isteği kabul edildi."));
        button(id === "friend-incoming" ? "Reddet" : "İptal et", () => socialAction("friend", { action: "remove", name: person.name }, "İstek kaldırıldı."));
      }
      row.append(actions);
      container.append(row);
    }
    if (!rows.length) container.append(node("p", "empty-list", "Henüz kayıt yok."));
  }
}
const openPersonMenu = userMenu({ socket, username, state: () => ({ ...state, server: serverId }), social: () => socialState, preferences: audioPrefs, applyAudio, message: openDirectMessage, mention: name => { showChat(true); const input = $("message"); input.value += "@" + name + " "; input.focus(); }, socialAction, toast });
function personName(name, text = name) {
  const user = state.users.find(user => user.name === name);
  const button = node("button", "person-name", user?.nickname ? text.replace(name, user.nickname) : text);
  button.dataset.speaker = name;
  button.setAttribute("aria-label", name + " kullanıcı işlemleri");
  button.setAttribute("aria-haspopup", "dialog");
  button.onclick = event => openPersonMenu(name, event);
  button.oncontextmenu = event => { event.preventDefault(); openPersonMenu(name, event); };
  return button;
}
socket.on("social", (value) => {
  socialState = value;
  renderFriends();
});
socket.on("friendPresence", value => {
  const friend = socialState.friends.find(person => person.name === value.name);
  if (friend && typeof value.online === "boolean") { friend.online = value.online; renderFriends(); }
});
socket.on("userUpdate", (value) => {
  const user = state.users.find((u) => u.id === value.id);
  if (!user) return;
  if (typeof value.muted === "boolean") user.muted = value.muted;
  for (const key of ["serverMuted", "serverDeafened"]) if (typeof value[key] === "boolean") user[key] = value[key];
  if (typeof value.sharing === "boolean") user.sharing = value.sharing;
  if (typeof value.avatar === "string") user.avatar = value.avatar;
  if (["online", "idle", "dnd"].includes(value.status)) user.status = value.status;
  peers.forEach((p, id) => updateScreen(p, id));
  render();
  syncPeers();
  applyAudio();
});
async function saveSettings() {
  if (!me) return;
  try {
    const result = await socket.timeout(5000).emitWithAck("settings", {
      noise: $("noise").checked, quality: Number($("quality").value), shareAudio: $("share-audio").checked,
    });
    if (result.error) throw Error(result.error);
  } catch {
    toast("Kişisel ayarlar kaydedilemedi. Tekrar dene.");
  }
}
async function applySettings(value) {
  $("noise").checked = value.noise;
  $("quality").value = value.quality;
  if (!display) $("share-audio").checked = value.shareAudio;
  const current = microphone;
  if (current) {
    try {
      await current.setNoiseSuppression(value.noise);
      if (current === microphone) noiseStatus();
    } catch { toast("Mikrofon ayarı uygulanamadı."); }
  }
}
$("quality").onchange = saveSettings;
$("share-audio").onchange = saveSettings;
socket.on("settings", applySettings);
function closeServerDialogs() { for (const dialog of ["person-dialog", "server-profile-dialog", "roles-dialog", "bans-dialog", "channel-dialog"]) $(dialog).close(); }
async function selectServer(id) {
  closeServerDialogs();
  if (!me) return;
  generation++;
  stopVoice();
  try {
    const result = await socket.timeout(5000).emitWithAck("selectServer", id);
    if (result.error) {
      if (id !== "community") return selectServer("community");
      return toast(result.error);
    }
    if (!socket.connected) return;
    state = result.state;
    serverId = state.server;
    const channels = state.rooms;
    voiceRoom = channels.find((r) => r.kind === "voice" && !r.private).id;
    $("message").value = "";
    $("messages").replaceChildren();
    joinRoom(channels.find((r) => r.kind === "text" && !r.private).id);
    render();
    renderFriends();
  } catch {
    toast("Sunucuya geçilemedi. Tekrar dene.");
  }
}
$("new-server").onclick = () => {
  if (!me) return toast("Önce sunucuya bağlanmalısın.");
  $("server-form").reset();
  $("server-error").textContent = "";
  $("server-dialog").showModal();
};
$("cancel-server").onclick = () => $("server-dialog").close();
$("server-form").onsubmit = async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  try {
    const result = await socket.timeout(5000).emitWithAck("manageServer", { name: $("server-input").value });
    if (result.error) throw Error(result.error);
    $("server-dialog").close();
    selectServer(result.id);
  } catch (error) {
    $("server-error").textContent = error.message || "Sunucu oluşturulamadı.";
  } finally {
    button.disabled = false;
  }
};
$("delete-server").onclick = async () => {
  const current = state.servers.find((s) => s.id === serverId);
  if (!current || !confirm(current.name + " sunucusu ve tüm kanalları kalıcı olarak silinsin mi?")) return;
  try {
    const result = await socket.timeout(5000).emitWithAck("manageServer", { id: current.id });
    if (result.error) toast(result.error);
  } catch {
    toast("Sunucu silinemedi. Tekrar dene.");
  }
};
$("leave-server").onclick = async () => {
  const current = state.servers.find((s) => s.id === serverId);
  if (!current || !confirm(current.name + " sunucusundan ayrılmak istiyor musun?")) return;
  try {
    const result = await socket.timeout(5000).emitWithAck("leaveServer", current.id);
    if (result.error) toast(result.error);
  } catch { toast("Sunucudan ayrılınamadı. Tekrar dene."); }
};
function register() {
  const name = username;
  socket.emit("register", name, async (data) => {
    me = data.id;
    admin = data.admin;
    const previous = data.settings.server;
    applySettings(data.settings);
    state = data.state;
    socialState = data.social;
    renderFriends();
    serverId = "community";
    render();
    $("my-name").textContent = name;
    $("my-avatar").textContent = initials(name);
    $("connection").textContent = "Çevrimiçi";
    const url = new URL(location.href);
    const invite = url.searchParams.get("invite");
    if (invite) {
      try {
        const result = await socket.timeout(5000).emitWithAck("joinInvite", invite);
        if (result.error) throw Error(result.error);
        url.searchParams.delete("invite");
        history.replaceState(null, "", url);
        return selectServer(result.id);
      } catch (error) { toast(error.message || "Davete katılınamadı."); }
    }
    if (previous === "community") joinRoom(room);
    else selectServer(previous);
  });
}
socket.on("connect", register);
socket.on("connect_error", (error) => {
  if (error.message === "Giriş gerekli") location.reload();
});
socket.on("disconnect", () => {
  generation++;
  stopVoice(false);
  me = null;
  $("connection").textContent = "Yeniden bağlanıyor…";
  $("voice-status").textContent = "Sunucu bağlantısı kesildi.";
});
socket.on("closed", () => joinRoom(state.rooms.find((r) => r.server === serverId && r.kind === "text" && !r.private)?.id || "lounge"));
socket.on("serverClosed", () => selectServer("community"));
socket.on("disconnect", (reason) => {
  if (reason === "io server disconnect") location.reload();
});
if (username) socket.connect();

function selectVoice(id) {
  generation++;
  stopVoice();
  voiceRoom = id;
  render();
}
socket.on("voiceClosed", () => selectVoice(state.rooms.find((r) => r.server === serverId && r.kind === "voice" && !r.private)?.id || "salon"));
socket.on("voiceMoved", id => { selectVoice(id); joinVoice(); mobilePane("voice"); toast("Bir yönetici seni başka bir ses kanalına taşıdı."); });
window.addEventListener("keydown", (event) => {
  if (
    event.ctrlKey &&
    event.code === "KeyM" &&
    !event.altKey &&
    !event.shiftKey &&
    stream
  ) {
    event.preventDefault();
    if (!event.repeat) $("mute").click();
  }
});
$("mute").title = "Ctrl+M";
let pendingHistory;
function joinRoom(id) {
  if (!me) return;
  room = id;
  const request = { events: [] };
  pendingHistory = request;
  socket.timeout(10000).emit("join", id, (error, messages) => {
    if (pendingHistory !== request) return;
    pendingHistory = null;
    if (error || messages?.error) return toast("Kanal yüklenemedi; tekrar seçebilirsin.");
    if (messages === null) return joinRoom(state.rooms.find((r) => r.server === serverId && r.kind === "text" && !r.private)?.id || "lounge");
    if (id !== room) return;
    $("messages").replaceChildren();
    if (!messages.length) {
      const box = node("div", "chat-empty");
      box.append(
        node("strong", "", "Sohbetin başladığı yer."),
        node("span", "", "Bir merhaba bırak. Gerisi kendiliğinden gelir."),
      );
      $("messages").append(box);
    }
    messages.forEach(addMessage);
    request.events.forEach((apply) => apply());
  });
}
socket.on("state", (next) => {
  if (next.server !== serverId) return;
  if (stream) {
    const previous = new Set(state.users.filter((u) => u.voice && u.voiceRoom === voiceRoom && u.id !== me).map((u) => u.id));
    const current = new Set(next.users.filter((u) => u.voice && u.voiceRoom === voiceRoom && u.id !== me).map((u) => u.id));
    if ([...current].some((id) => !previous.has(id))) voiceCue(true);
    else if ([...previous].some((id) => !current.has(id))) voiceCue(false);
  }
  state = { ...state, ...next };
  applyAudio();
  if (!state.servers.some((s) => s.id === serverId)) selectServer("community");
  peers.forEach((p, id) => updateScreen(p, id));
  render();
  syncPeers();
});
socket.on("servers", (servers) => {
  const before = state.servers.find(server => server.id === serverId), after = servers.find(server => server.id === serverId);
  if (before?.role !== after?.role || before?.owner !== after?.owner) closeServerDialogs();
  state.servers = servers;
  render();
});
function render() {
  const ownProfile = state.users.find((u) => u.id === me);
  if (ownProfile) {
    $("my-avatar").replaceChildren(...avatar(ownProfile.name).childNodes);
    $("my-avatar").dataset.status = ownProfile.status;
    if (socket.connected) $("connection").textContent = ({ online: "Çevrimiçi", idle: "Boşta", dnd: "Rahatsız etmeyin" }[ownProfile.status]) || "Çevrimiçi";
  }
  const channels = state.rooms.filter((r) => r.server === serverId);
  const online = state.users.filter((u) => u.server === serverId);
  const textCounts = new Map(), voiceMembers = new Map();
  for (const user of online) {
    if (user.room) textCounts.set(user.room, (textCounts.get(user.room) || 0) + 1);
    if (user.voice && user.voiceRoom) {
      if (!voiceMembers.has(user.voiceRoom)) voiceMembers.set(user.voiceRoom, []);
      voiceMembers.get(user.voiceRoom).push(user);
    }
  }
  const currentServer = state.servers.find((s) => s.id === serverId);
  const canManage = (serverId === "community" && admin) || currentServer?.owner === username;
  const canModerate = canManage || currentServer?.role === "moderator";
  $("manage-roles").hidden = !canManage || serverId === "community";
  $("manage-bans").hidden = !canModerate || serverId === "community";
  const inviteUrl = new URL(location.origin + location.pathname);
  if (currentServer?.invite) inviteUrl.searchParams.set("invite", currentServer.invite);
  $("invite").href = inviteUrl;
  $("server-name").textContent = currentServer?.name || "Sesli Topluluğu";
  $("delete-server").hidden = !canManage || serverId === "community";
  $("leave-server").hidden = serverId === "community";
  $("leave-server").disabled = currentServer?.owner === username;
  $("leave-server").title = currentServer?.owner === username ? "Sunucu sahibi ayrılmak için sunucuyu silmelidir." : "Üyeliğini sonlandır";
  if (renderedServers !== state.servers || renderedServerId !== serverId) {
  renderedServers = state.servers;
  renderedServerId = serverId;
  $("servers").replaceChildren();
  for (const s of state.servers) {
    const button = node("button", "server-icon" + (s.id === serverId ? " current-server" : ""), initials(s.name));
    button.title = s.name;
    button.setAttribute("aria-label", s.name + " sunucusuna geç");
    button.setAttribute("aria-pressed", String(s.id === serverId));
    button.onclick = () => { if (s.id !== serverId) selectServer(s.id); };
    $("servers").append(button);
  }
  }
  if (channels.length && !channels.some((r) => r.id === voiceRoom))
    selectVoice(channels.find((r) => r.kind === "voice" && !r.private).id);
  const current = state.rooms.find((r) => r.id === room);
  if (current) {
    $("room-title").textContent = current.name;
    $("room-description").textContent = "Metin kanalı";
  }
  $("rooms").replaceChildren();

  for (const kind of ["text", "voice"]) {
    const text = kind === "text";
    const heading = node(
      "div",
      "section-title",
      text ? "METİN KANALLARI" : "SES KANALLARI",
    );
    if (canModerate) {
      const add = node("button", "", "+");
      add.title = text ? "Metin kanalı oluştur" : "Ses kanalı oluştur";
      add.onclick = () => {
        const name = prompt(add.title);
        if (name)
          socket.emit("manage", { kind, name }, (error) => {
            if (error) toast(error);
          });
      };
      heading.append(add);
    }
    const categoryKey = username + ":" + serverId + ":" + kind;
    const section = channelGroup($("rooms"), categoryKey, heading), categories = new Map();
    for (const channel of channels.filter((r) => r.kind === kind)) {
      let container = section;
      if (channel.category) {
        if (!categories.has(channel.category)) categories.set(channel.category, channelGroup(section, categoryKey + ":" + channel.category, channel.category));
        container = categories.get(channel.category);
      }
      const row = node("div", "channel");
      const selected = channel.id === (text ? room : voiceRoom);
      const connected = !text && state.users.some((u) => u.id === me && u.voice && u.voiceRoom === channel.id);
      const button = node("button", "room" + (selected ? " active" : "") + (connected ? " voice-connected" : ""));
      button.setAttribute("aria-pressed", String(selected));
      const count = text ? textCounts.get(channel.id) || 0 : voiceMembers.get(channel.id)?.length || 0;
      const symbol = node("span", "room-symbol", text ? "#" : ""); if (!text) symbol.append(icon("speaker"));
      button.append(
        symbol,
        node("strong", "", channel.name),
        node("span", "room-count", String(count)),
      );
      if (channel.private) { button.append(node("span", "private-badge", "Özel")); button.disabled = !canModerate; button.title = "Özel kanal · yönetim rolleri"; }
      button.onclick = () => {
        if (!text) {
          if (connected) { mobilePane("voice"); return; }
          selectVoice(channel.id);
          joinVoice();
          mobilePane("voice");
          return;
        }
        if (selected) {
          if (text) showChat(true);
          return;
        }
        if (text) {
          joinRoom(channel.id);
          showChat(true);
        }
      };
      row.append(button);
      if (canModerate) {
        const settings = node("button", "channel-settings", "⋯"); settings.setAttribute("aria-label", channel.name + " kanal ayarları");
        settings.onclick = () => editChannel(socket, channel, serverId); row.append(settings);
        row.oncontextmenu = event => { event.preventDefault(); editChannel(socket, channel, serverId); };
      }
      if (canModerate && channel.id.includes("-") && channels.filter((r) => r.kind === kind).length > 1) {
        const remove = node("button", "", "×");
        remove.title = channel.name + " kanalını sil";
        remove.onclick = () => {
          if (confirm(channel.name + " kapatılsın ve içeriği silinsin mi?"))
            socket.emit("manage", { id: channel.id }, (error) => {
              if (error) toast(error);
            });
        };
        row.append(remove);
      }
      container.append(row);
      if (!text) {
        const participants = node("div", "channel-members");
        participants.setAttribute("role", "group");
        participants.setAttribute("aria-label", channel.name + " katılımcıları");
        for (const user of voiceMembers.get(channel.id) || []) {
          const member = node("div", "channel-member" + (user.muted || user.serverMuted ? " is-muted" : ""));
          member.append(avatar(user.name), personName(user.name));
          if (user.sharing) member.append(node("span", "live-badge", "YAYINDA"));
          if (user.muted || user.serverMuted || user.serverDeafened) member.append(node("span", "muted-badge", user.serverDeafened ? "sağır" : "sessiz"));
          participants.append(member);
        }
        container.append(participants);
      }
    }
  }
  const search = $("people-search").value.toLocaleLowerCase("tr");
  $("online-count").textContent = online.length;
  $("online-users").replaceChildren();
  for (const user of online.filter((u) => u.name.toLocaleLowerCase("tr").includes(search))) {
    const row = node("div", "online-user");
    const label = node("div", "user-label");
    label.append(personName(user.name, user.name + (user.id === me ? " (sen)" : "")),
      node("small", "", user.sharing ? "Ekranını paylaşıyor" : user.voice ? "Sesli sohbette" : "Çevrim içi"));
    const open = node("button", "open-chat", "↗");
    open.setAttribute("aria-label", user.name + " ile ortak kanala git");
    open.onclick = () => {
      if (user.room) joinRoom(user.room);
      showChat(true);
    };
    row.append(avatar(user.name), label, open);
    $("online-users").append(row);
  }
  if (!$("online-users").children.length)
    $("online-users").append(node("p", "empty-list", search ? "Aramana uygun kimse bulunamadı." : "Henüz kimse çevrim içi değil."));
  $("voice-title").textContent =
    state.rooms.find((r) => r.id === voiceRoom)?.name || "Ses kanalı";
  const members = online.filter(
    (u) => u.room === room || u.voiceRoom === voiceRoom,
  );

  $("member-count").textContent = members.length;
  $("members").replaceChildren();
  $("voice-people").replaceChildren();
  members.forEach((u) => {
    const el = node("div", "member");
    const label = node("div");
    label.append(
      personName(u.name, u.name + (u.id === me ? " (sen)" : "")),
      node(
        "small",
        "",
        u.voice
          ? u.muted
            ? "Mikrofon kapalı"
            : "Sesli sohbette"
          : "Çevrimiçi",
      ),
    );
    el.append(avatar(u.name), label);
    $("members").append(el);
    if (u.voiceRoom === voiceRoom) {
      const p = node("div", "voice-person" + (u.muted ? " is-muted" : ""));
      p.append(
        avatar(u.name),
        personName(u.name, u.name + (u.muted ? " · sessiz" : "")),
      );
      $("voice-people").append(p);
    }
  });
  const count = members.filter((u) => u.voiceRoom === voiceRoom).length;
  $("voice-count").textContent = `${count} kişi seste`;
  if (!count) {
    const e = node("div", "empty-voice", "♫");
    e.append(node("span", "", "İlk ses senden gelsin."));
    $("voice-people").append(e);
  }
}
function addMessage(msg) {
  if (msg.room && msg.room !== room || [...$("messages").children].some((el) => el.dataset.messageId === msg.id)) return;
  $("messages").querySelector(".chat-empty")?.remove();
  const row = node("div", "message");
  row.dataset.messageId = msg.id;
  const body = node("div", "message-content");
  const time = node(
    "time",
    "",
    new Date(msg.time).toLocaleTimeString("tr", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  body.append(personName(msg.name), time, node("p", "", msg.body));
  if (msg.attachment) {
    const link = node("a", "attachment", "Dosyayı aç / indir: " + msg.attachment);
    link.href = "/api/attachment/" + encodeURIComponent(msg.id); link.target = "_blank"; link.rel = "noopener";
    body.append(link);
    if (/\.(png|jpe?g)$/i.test(msg.attachment)) {
      const preview = node("img", "attachment-preview"); preview.src = link.href;
      preview.alt = msg.attachment; preview.loading = "lazy"; body.append(preview);
    }
  }
  const reactions = node("div", "reactions");
  const trigger = node("button", "reaction-trigger"); trigger.append(icon("reaction"));
  trigger.setAttribute("aria-label", "Tepki ekle");
  trigger.setAttribute("aria-expanded", "false");
  const picker = node("div", "reaction-picker"); picker.popover = "auto";
  picker.setAttribute("role", "group"); picker.setAttribute("aria-label", "Emoji tepkileri");
  trigger.popoverTargetElement = picker;
  picker.addEventListener("toggle", () => {
    trigger.setAttribute("aria-expanded", String(picker.matches(":popover-open")));
  });
  trigger.onclick = () => {
    const bounds = trigger.getBoundingClientRect();
    picker.style.left = Math.max(8, Math.min(bounds.left, innerWidth - 208)) + "px";
    picker.style.top = Math.max(8, bounds.top - 60) + "px";
  };
  const reactionCount = node("span", "reaction-count", (msg.reactions || []).map((r) => `${r.emoji} ${r.count}`).join(" · "));
  for (const emoji of ["👍", "❤️", "😂", "🎉"]) {
    const control = node("button", "message-control", emoji);
    control.setAttribute("aria-label", emoji + " tepkisi");
    control.onclick = async () => {
      picker.hidePopover();
      try { const result = await socket.timeout(5000).emitWithAck("reactMessage", { id: msg.id, emoji }); if (result.error) toast(result.error); }
      catch { toast("Tepki kaydedilemedi."); }
    };
    picker.append(control);
  }
  reactions.append(trigger, picker, reactionCount); body.append(reactions);
  const currentServer = state.servers.find((s) => s.id === serverId);
  const moderator = currentServer?.owner === username || currentServer?.role === "moderator" || serverId === "community" && admin;
  if (msg.name === username || moderator) {
    for (const [text, remove] of msg.name === username ? [["Düzenle", false], ["Sil", true]] : [["Sil", true]]) {
      const control = node("button", "message-control", text);
      control.onclick = async () => {
        const value = remove ? (confirm("Mesaj silinsin mi?") ? null : undefined) : prompt("Mesajı düzenle", body.querySelector("p").textContent);
        if (value === undefined || !remove && value === null) return;
        try {
          const result = await socket.timeout(5000).emitWithAck("editMessage", { id: msg.id, body: value });
          if (result.error) toast(result.error);
        } catch { toast("Mesaj değiştirilemedi."); }
      };
      body.append(control);
    }
  }
  row.append(avatar(msg.name), body);
  $("messages").append(row);
  while ($("messages").children.length > 100) $("messages").firstChild.remove();
  $("messages").scrollTop = $("messages").scrollHeight;
}
function messageEvent(handler) {
  return (value) => {
    if (pendingHistory) {
      pendingHistory.events.push(() => handler(value));
      if (pendingHistory.events.length > 300) pendingHistory.events.shift();
    }
    handler(value);
  };
}
socket.on("message", messageEvent(addMessage));
$("attachment-input").onchange = async () => {
  const input = $("attachment-input"); const file = input.files[0]; if (!file) return;
  input.disabled = true;
  try {
    if (file.size > 2 * 1024 * 1024) throw Error("Dosya en fazla 2 MB olmalı.");
    const response = await fetch("/api/attachment/" + encodeURIComponent(room), { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) }, body: file });
    if (!response.ok) { const result = await response.json().catch(() => ({})); throw Error(result.error || "Dosya gönderilemedi."); }
  } catch (error) { toast(error.message); }
  finally { input.value = ""; input.disabled = false; }
};
socket.on("reactions", messageEvent((value) => {
  const row = [...$("messages").children].find((el) => el.dataset.messageId === value.id);
  const counter = row?.querySelector(".reaction-count");
  if (counter) counter.textContent = value.reactions.map((r) => `${r.emoji} ${r.count}`).join(" · ");
}));
socket.on("messageChanged", messageEvent((value) => {
  const row = [...$("messages").children].find((el) => el.dataset.messageId === value.id);
  if (!row) return;
  if (value.body === null) row.remove();
  else row.querySelector("p").textContent = value.body;
}));
$("message-form").onsubmit = (e) => {
  e.preventDefault();
  const input = $("message");
  if (!me || !input.value.trim()) return;
  const value = input.value;
  socket.timeout(5000).emit("message", value, (err, result) => {
    if (err) return toast("Mesaj gönderilemedi. Tekrar dene.");
    if (result.error) return toast(result.error);
    if (input.value === value) input.value = "";
  });
};
function voiceControls(on) {
  $("join-voice").hidden = on;
  ["share", "mute", "deafen", "leave-voice"].forEach(
    (id) => ($(id).hidden = !on),
  );
}
function closePeer(id) {
  router.remove(id);
  const peer = peers.get(id);
  if (peer) {
    peer.pc.close();
    peer.video.remove();
    peer.card.remove();
    peer.audio.remove();
    peer.screenAudio.remove();
    peers.delete(id);
  }
}
function stopVoice(notify = true) {
  router.stop();
  androidVoice(false);
  if (stream && notify) voiceCue(false);
  endShare();
  microphoneRequest?.abort();
  microphoneRequest = null;
  stream?.getTracks().forEach((t) => t.stop());
  microphone?.stop();
  microphone = null;
  stream = null;
  [...peers.keys()].forEach(closePeer);
  muted = false;
  deafened = false;
  $("mute").textContent = "Mikrofonu kapat";
  $("deafen").textContent = "Sesi kapat";
  voiceControls(false);
  $("join-voice").disabled = false;
  $("voice-status").textContent = "";
  $("share-recovery").hidden = true;
  $("noise-status").textContent = "Ses bağlantısında etkinleşir.";
  if (notify && socket.connected) socket.emit("voice", false);
}
function noiseStatus() {
  $("noise-status").textContent = !$("noise").checked ? "Gürültü engelleme kapalı." :
    microphone?.enhanced ? "Gelişmiş gürültü engelleme açık (RNNoise)." : "Temel tarayıcı filtresi açık; gelişmiş filtre yüklenemedi.";
}
async function joinVoice() {
  if (!me) return toast("Önce sunucuya bağlanmalısın.");
  microphoneRequest?.abort();
  const request = new AbortController();
  microphoneRequest = request;
  const version = ++generation;
  $("join-voice").disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        "Mikrofon için HTTPS veya localhost üzerinden açmalısın.",
      );
    const noiseEnabled = $("noise").checked;
    const media = await createMicrophone(noiseEnabled, request.signal, audioPrefs.value);
    if (media.deviceFallback) { audioPrefs.value.inputId = ""; audioPrefs.save(); toast("Kaydedilen mikrofon bulunamadı; sistem varsayılanı kullanılıyor."); }
    if (version !== generation) {
      media.stop();
      return;
    }
    microphone = media;
    stream = media.stream;
    if (noiseEnabled !== $("noise").checked) await media.setNoiseSuppression($("noise").checked);
    if (version !== generation) return;
    if (media.processor) media.processor.onprocessorerror = () => {
      if (microphone !== media) return;
      generation++;
      stopVoice();
      toast("Gürültü filtresi durdu. Ses kanalına tekrar katıl.");
    };
    noiseStatus();
    const result = await socket.timeout(5000).emitWithAck("voice", voiceRoom);
    if (version !== generation) return;
    if (result.error) throw new Error(result.error);
    voiceControls(true);
    androidVoice(true);
    voiceCue(true);
    $("voice-status").textContent =
      "Sese katıldın · Kulaklık kullanmanı öneririz.";
    syncPeers();
    applyAudio();
  } catch (err) {
    if (version === generation) {
      stopVoice();
      toast(
        err.name === "NotAllowedError"
          ? "Mikrofon izni verilmedi. Tarayıcı izinlerini kontrol et."
          : err.message || "Ses bağlantısı kurulamadı.",
      );
    }
  } finally {
    if (version === generation) $("join-voice").disabled = false;
  }
}
$("join-voice").onclick = joinVoice;
$("leave-voice").onclick = () => {
  generation++;
  stopVoice();
};
$("mute").onclick = () => {
  muted = !muted;
  applyAudio();
  socket.emit("muted", muted);
  $("mute").textContent = muted ? "Mikrofonu aç" : "Mikrofonu kapat";
};
$("deafen").onclick = () => {
  deafened = !deafened;
  applyAudio();
  $("deafen").textContent = deafened ? "Sesi aç" : "Sesi kapat";
};
function updateScreen(peer, id) {
  const sharing = !!state.users.find((u) => u.id === id)?.sharing;
  peer.card.hidden = !sharing;
  peer.video.hidden = !sharing || !peer.watching;
  peer.watch.textContent = peer.watching ? "İzlemeyi bırak" : "Yayını izle";
  peer.screenAudio.muted = true;
  router.update(id, "screen", { enabled: sharing && peer.watching });
  if (sharing && peer.watching) {
    if (peer.video.srcObject !== peer.videoStream) peer.video.srcObject = peer.videoStream || null;
    if (peer.screenAudio.srcObject !== peer.screenStream) {
      peer.screenAudio.srcObject = peer.screenStream || null;
      if (peer.screenStream) peer.screenAudio.play().catch(() => toast("Yayın sesi için sayfaya tıkla."));
    }
  } else {
    peer.video.pause();
    peer.video.srcObject = null;
    peer.screenAudio.pause();
    peer.screenAudio.srcObject = null;
  }
}
async function makePeer(id) {
  if (peers.has(id)) return peers.get(id);
  const { iceServers } = await getConfig();
  if (
    !stream ||
    state.users.find(user => user.id === me)?.serverDeafened ||
    !state.users.some(
      (u) => u.id === id && u.voice && !u.serverDeafened && u.voiceRoom === voiceRoom,
    )
  )
    return null;
  if (peers.has(id)) return peers.get(id);
  const pc = new RTCPeerConnection({ iceServers });
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.muted = true;
  document.body.append(audio);
  const video = node("video");
  video.autoplay = true;
  video.controls = true;
  video.muted = true;
  video.playsInline = true;
  const card = node("section", "screen-card");
  card.hidden = true;
  const heading = node("div", "screen-heading");
  const watch = node("button", "", "İzlemeyi bırak");
  heading.append(node("strong", "", state.users.find((u) => u.id === id)?.name || "Yayın"), watch);
  card.append(heading, video);
  $("screens").append(card);
  const screenAudio = document.createElement("audio");
  screenAudio.className = "screen-audio";
  screenAudio.autoplay = true;
  screenAudio.muted = true;
  document.body.append(screenAudio);
  const volumeLabel = node("label", "", "Yayın sesi");
  const volume = node("input", "screen-volume");
  volume.type = "range"; volume.min = "0"; volume.max = "100"; volume.value = "100";
  volume.setAttribute("aria-label", "Yayın sesi");
  volume.oninput = () => router.update(id, "screen", { volume: Number(volume.value) / 100 });
  volumeLabel.append(volume); card.append(volumeLabel);
  const peer = { pc, audio, video, card, watch, screenAudio, watching: true, candidates: [] };
  watch.onclick = () => {
    peer.watching = !peer.watching;
    updateScreen(peer, id);
  };
  peers.set(id, peer);
  const isolated = audioPrefs.person(state.users.find(user => user.id === id)?.name || "").deafened;
  stream.getTracks().forEach((track) => peer.micSender = isolated ? pc.addTransceiver("audio", { direction: "sendrecv", streams: [stream] }).sender : pc.addTrack(track, stream));
  if (me < id) {
    peer.sender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
    peer.screenSender = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
    if (display) await peer.sender.replaceTrack(display);
    if (screenAudioFor(id)) await peer.screenSender.replaceTrack(screenAudioFor(id));
  }
  pc.onicecandidate = (e) => {
    if (e.candidate)
      socket.emit("signal", {
        to: id,
        data: { candidate: e.candidate.toJSON() },
      });
  };
  pc.ontrack = (e) => {
    if (e.track.kind === "video") {
      peer.videoStream = new MediaStream([e.track]);
      updateScreen(peer, id);
      return;
    }
    const audios = pc.getTransceivers().filter((t) => t.receiver.track.kind === "audio");
    if (e.transceiver === audios[1]) {
      peer.screenStream = new MediaStream([e.track]);
      router.attach(id, state.users.find(user => user.id === id)?.name || id, peer.screenStream, "screen").then(() => { if (peers.get(id) === peer) updateScreen(peer, id); else router.remove(id); }).catch(error => toast(error.message));
      updateScreen(peer, id);
      return;
    }
    audio.srcObject = new MediaStream([e.track]);
    router.attach(id, state.users.find(user => user.id === id)?.name || id, audio.srcObject, "voice").then(() => { if (peers.get(id) === peer) applyAudio(); else router.remove(id); }).catch(error => toast(error.message));
    audio.play().catch(() => toast("Sesi başlatmak için sayfaya tıkla."));
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed")
      $("voice-status").textContent =
        "Bir ses bağlantısı kurulamadı. Farklı ağlarda TURN sunucusu gerekebilir.";
  };
  return peer;
}
async function syncPeers() {
  const self = state.users.find((u) => u.id === me);
  const others = state.users.filter(
    (u) => u.voice && !u.serverDeafened && !self?.serverDeafened && u.voiceRoom === voiceRoom && u.id !== me,
  );
  const wanted = new Set(others.map((u) => u.id));
  peers.forEach((_p, id) => {
    if (!wanted.has(id) || !self?.voice) closePeer(id);
  });
  if (!stream || !self?.voice) return;
  for (const u of others) {
    if (me < u.id && !peers.has(u.id)) {
      try {
        const peer = await makePeer(u.id);
        if (!peer || peer.pc.signalingState !== "stable") continue;
        await peer.pc.setLocalDescription(await peer.pc.createOffer());
        socket.emit("signal", {
          to: u.id,
          data: { description: peer.pc.localDescription.toJSON() },
        });
      } catch {
        $("voice-status").textContent =
          "Ses bağlantısı kesildi. Ayrılıp tekrar katılabilirsin.";
      }
    }
  }
}
socket.on("signal", async ({ from, data, serverMuted }) => {
  try {
    if (!stream) return;
    const sender = state.users.find(user => user.id === from);
    if (sender && typeof serverMuted === "boolean") { sender.serverMuted = serverMuted; applyAudio(); }
    const peer = await makePeer(from);
    if (!peer) return;
    const { pc } = peer;
    if (data.description) {
      await pc.setRemoteDescription(data.description);
      if (data.description.type === "offer") {
        const video = pc
          .getTransceivers()
          .find((t) => t.receiver.track.kind === "video");
        video.direction = "sendrecv";
        peer.sender = video.sender;
        const screenAudio = pc.getTransceivers().filter((t) => t.receiver.track.kind === "audio")[1];
        screenAudio.direction = "sendrecv";
        peer.screenSender = screenAudio.sender;
        if (display) await peer.sender.replaceTrack(display);
        if (screenAudioFor(from)) await peer.screenSender.replaceTrack(screenAudioFor(from));
      }
      for (const c of peer.candidates.splice(0)) await pc.addIceCandidate(c);
      if (data.description.type === "offer") {
        await pc.setLocalDescription(await pc.createAnswer());
        socket.emit("signal", {
          to: from,
          data: { description: pc.localDescription.toJSON() },
        });
      }
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
      else if (peer.candidates.length < 64) peer.candidates.push(data.candidate);
    }
  } catch {
    $("voice-status").textContent =
      "Ses bağlantısı kurulamadı. Ayrılıp tekrar katılabilirsin.";
  }
});
document.addEventListener("click", () =>
  peers.forEach((p) => {
    if (p.audio.paused && p.audio.srcObject) p.audio.play().catch(() => {});
    if (p.watching && p.screenAudio.paused && p.screenAudio.srcObject) p.screenAudio.play().catch(() => {});
  }),
);
document.addEventListener("click", () => router.resume().catch(() => {}));
$("invite").onclick = async (event) => {
  event.preventDefault();
  try {
    await navigator.clipboard.writeText($("invite").href);
    toast("Davet bağlantısı kopyalandı.");
  } catch {
    toast("Davet bağlantısını sağ tıklayıp kopyalayabilirsin.");
  }
};
window.addEventListener("beforeunload", () => stopVoice(false));

let display, displayAudio, nativeDisplayAudio, displayRequest;
function endShare() {
  displayRequest?.abort();
  displayRequest = null;
  nativeDisplayAudio?.stop();
  nativeDisplayAudio = null;
  if (!display) return;
  display.stop();
  displayAudio?.stop();
  display = null;
  displayAudio = null;
  peers.forEach((p) => p.sender?.replaceTrack(null).catch(() => {}));
  peers.forEach((p) => p.screenSender?.replaceTrack(null).catch(() => {}));
  $("share-audio").disabled = false;
  if (socket.connected) socket.emit("sharing", false);
  $("share").textContent = "Ekran paylaş";
  $("voice-status").textContent = "";
}
async function shareScreen(preferTab = false) {
  if (display) return endShare();
  const height = Number($("quality").value);
  const version = generation;
  const withAudio = $("share-audio").checked;
  const useNativeAudio = withAudio && !preferTab && !!window.sesliDesktopAudio && !!window.chrome?.webview;
  const request = new AbortController();
  displayRequest = request;
  $("share").disabled = true;
  $("share-recovery").hidden = true;
  let capturing = true;
  try {
    let media;
    if (window.sesliAndroidScreen) {
      const captured = await startAndroidScreen({ audio: withAudio, height, fps: Number($("fps").value) }, request.signal);
      if (request.signal.aborted || version !== generation || !stream) { captured.stop(); return; }
      nativeDisplayAudio = captured;
      captured.onerror = error => { if (nativeDisplayAudio === captured) { endShare(); if (error.name !== "AbortError") toast(error.message); } };
      media = captured.stream;
    } else {
    if (!navigator.mediaDevices?.getDisplayMedia)
      throw Error("Bu uygulama içi tarayıcı ekran paylaşımını desteklemiyor. Bağlantıyı masaüstü Chrome veya Edge'de aç.");
    media = await navigator.mediaDevices.getDisplayMedia({
      video: {
        ...(preferTab ? { displaySurface: "browser" } : {}),
        height: { ideal: height, max: height },
        width: { ideal: (height * 16) / 9, max: (height * 16) / 9 },
        frameRate: { ideal: Number($("fps").value), max: Number($("fps").value) },
      },
      audio: withAudio && !useNativeAudio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
      systemAudio: withAudio && !preferTab && !useNativeAudio ? "include" : "exclude",
      selfBrowserSurface: "exclude",
    });
    }
    const track = media.getVideoTracks()[0];
    if (version !== generation || !stream) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    display = track;
    capturing = false;
    if (useNativeAudio) {
      const captured = await startSystemAudio(request.signal);
      if (version !== generation || display !== track) { captured.stop(); return; }
      nativeDisplayAudio = captured;
      displayAudio = captured.stream.getAudioTracks()[0];
      captured.onerror = (error) => { if (nativeDisplayAudio === captured) { endShare(); toast(error.message); } };
    } else displayAudio = withAudio ? media.getAudioTracks()[0] : null;
    media.getAudioTracks().filter((t) => t !== displayAudio).forEach((t) => t.stop());
    $("share-audio").disabled = true;
    track.onended = endShare;
    await Promise.all(
      [...peers.entries()].map(async ([id, p]) => {
        try {
          await Promise.all([p.sender?.replaceTrack(track), p.screenSender?.replaceTrack(screenAudioFor(id))]);
        } catch (error) {
          if (p.pc.signalingState !== "closed" && peers.get(id) === p) throw error;
        }
      }),
    );
    if (display !== track) return;
    socket.emit("sharing", true);
    $("share").textContent = "Yayını durdur";
    const settings = track.getSettings();
    $("voice-status").textContent =
      "Yakalama · " +
      (settings.width && settings.height ? settings.width + " × " + settings.height : "Android ekranı") +
      " · " +
      Math.round(settings.frameRate || Number($("fps").value)) +
      " FPS · " + (displayAudio ? "Sesli yayın" : "Sessiz yayın");
    if (withAudio && !displayAudio) toast(window.sesliAndroidScreen ? "Ekran sesi Android 10 ve üzerinde kullanılabilir. Yayın şu an sessiz." : "Tarayıcı ses vermedi. Ses paylaşımını açarak yeniden dene; yayın şu an sessiz.");
  } catch (error) {
    if (version !== generation) return;
    endShare();
    const audioFailed = capturing && error.name === "NotReadableError" && /audio source/i.test(error.message);
    $("share-recovery").hidden = !audioFailed;
    const reason = audioFailed ? "Windows sistem sesini başlatamadı. Sekme sesiyle veya sessiz tekrar deneyebilirsin." : capturing ? ({
      NotAllowedError: "Ekran paylaşımına izin verilmedi veya seçim iptal edildi.",
      NotReadableError: "İşletim sistemi ekranı yakalayamadı. Ekran kayıt iznini kontrol et.",
      InvalidStateError: "Uygulama penceresini öne getirip Ekran paylaş düğmesine tekrar tıkla.",
      NotFoundError: "Paylaşılacak ekran veya pencere bulunamadı.",
      NotSupportedError: "Bu tarayıcı ekran paylaşımını desteklemiyor. Masaüstü Chrome veya Edge kullan.",
    }[error.name] || "Ekran yakalanamadı: " + error.message) :
      "Ekran yakalandı fakat aktarım kurulamadı: " + error.message;
    $("voice-status").textContent = reason;
    toast(reason);
  } finally {
    $("share").disabled = false;
  }
}
$("share").onclick = () => shareScreen();
$("retry-share-tab").onclick = () => {
  $("share-audio").checked = true;
  saveSettings();
  shareScreen(true);
};
$("retry-share-silent").onclick = () => {
  $("share-audio").checked = false;
  saveSettings();
  shareScreen();
};
$("noise").onchange = async () => {
  const current = microphone;
  if (!current) return saveSettings();
  try {
    await current.setNoiseSuppression($("noise").checked);
    if (current === microphone) noiseStatus();
    await saveSettings();
  } catch {
    if (current === microphone) $("noise").checked = !$("noise").checked;
    toast("Ses ayarı uygulanamadı.");
  }
};
