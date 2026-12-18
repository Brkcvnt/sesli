let voiceRoom = "salon",
  admin = false;
import { authenticate } from "./account.js";
const username = await authenticate();
const $ = (id) => document.getElementById(id);
const socket = io({ autoConnect: false });
let me,
  room = "lounge",
  state = { rooms: [], users: [] },
  stream,
  muted = false,
  deafened = false,
  generation = 0;
const peers = new Map();
const config = fetch("/api/config").then((r) => r.json());
const toast = (text) => {
  $("toast").textContent = text;
  $("toast").style.display = "block";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($("toast").style.display = "none"), 3500);
};
const initials = (name) => name.slice(0, 2).toLocaleUpperCase("tr");
function node(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
function avatar(name) {
  return node("div", "avatar", initials(name));
}
function register() {
  const name = username;
  socket.emit("register", name, (data) => {
    me = data.id;
    admin = data.admin;
    render();
    $("my-name").textContent = name;
    $("my-avatar").textContent = initials(name);
    $("connection").textContent = "Çevrimiçi";
    joinRoom(room);
  });
}
socket.on("connect", register);
socket.on("disconnect", () => {
  generation++;
  stopVoice(false);
  me = null;
  $("connection").textContent = "Yeniden bağlanıyor…";
  $("voice-status").textContent = "Sunucu bağlantısı kesildi.";
});
socket.on("closed", () => joinRoom("lounge"));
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
socket.on("voiceClosed", () => selectVoice("salon"));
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
function joinRoom(id) {
  if (!me) return;
  room = id;
  socket.emit("join", id, (messages) => {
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
  });
}
socket.on("state", (next) => {
  state = next;
  peers.forEach(
    (p, id) =>
      (p.video.hidden = !state.users.find((u) => u.id === id)?.sharing),
  );
  render();
  syncPeers();
});
function render() {
  if (state.rooms.length && !state.rooms.some((r) => r.id === voiceRoom))
    selectVoice("salon");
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
    if (admin) {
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
    $("rooms").append(heading);
    for (const channel of state.rooms.filter((r) => r.kind === kind)) {
      const row = node("div", "channel");
      const selected = channel.id === (text ? room : voiceRoom);
      const button = node("button", selected ? "room active" : "room");
      button.setAttribute("aria-pressed", String(selected));
      const count = state.users.filter(
        (u) => (text ? u.room : u.voiceRoom) === channel.id,
      ).length;
      button.append(
        node("span", "room-symbol", text ? "#" : "♫"),
        node("strong", "", channel.name),
        node("span", "room-count", String(count)),
      );
      button.onclick = () => {
        if (selected) return;
        if (text) joinRoom(channel.id);
        else selectVoice(channel.id);
      };
      row.append(button);
      if (admin && channel.id.includes("-")) {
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
      $("rooms").append(row);
    }
  }
  $("voice-title").textContent =
    state.rooms.find((r) => r.id === voiceRoom)?.name || "Ses kanalı";
  const members = state.users.filter(
    (u) => u.room === room || u.voiceRoom === voiceRoom,
  );

  $("member-count").textContent = members.length;
  $("members").replaceChildren();
  $("voice-people").replaceChildren();
  members.forEach((u) => {
    const el = node("div", "member");
    const label = node("div");
    label.append(
      node("strong", "", u.name + (u.id === me ? " (sen)" : "")),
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
        node("span", "", u.name + (u.muted ? " · sessiz" : "")),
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
  $("messages").querySelector(".chat-empty")?.remove();
  const row = node("div", "message");
  const body = node("div", "message-content");
  const time = node(
    "time",
    "",
    new Date(msg.time).toLocaleTimeString("tr", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  body.append(node("strong", "", msg.name), time, node("p", "", msg.body));
  row.append(avatar(msg.name), body);
  $("messages").append(row);
  while ($("messages").children.length > 100) $("messages").firstChild.remove();
  $("messages").scrollTop = $("messages").scrollHeight;
}
socket.on("message", addMessage);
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
  const peer = peers.get(id);
  if (peer) {
    peer.pc.close();
    peer.video.remove();
    peer.audio.remove();
    peers.delete(id);
  }
}
function stopVoice(notify = true) {
  endShare();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  [...peers.keys()].forEach(closePeer);
  muted = false;
  deafened = false;
  $("mute").textContent = "Mikrofonu kapat";
  $("deafen").textContent = "Sesi kapat";
  voiceControls(false);
  $("voice-status").textContent = "";
  if (notify && socket.connected) socket.emit("voice", false);
}
$("join-voice").onclick = async () => {
  if (!me) return toast("Önce sunucuya bağlanmalısın.");
  const version = ++generation;
  $("join-voice").disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        "Mikrofon için HTTPS veya localhost üzerinden açmalısın.",
      );
    const media = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: $("noise").checked,
        autoGainControl: true,
      },
      video: false,
    });
    if (version !== generation) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = media;
    const result = await socket.timeout(5000).emitWithAck("voice", voiceRoom);
    if (version !== generation) return;
    if (result.error) throw new Error(result.error);
    voiceControls(true);
    $("voice-status").textContent =
      "Sese katıldın · Kulaklık kullanmanı öneririz.";
    syncPeers();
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
    $("join-voice").disabled = false;
  }
};
$("leave-voice").onclick = () => {
  generation++;
  stopVoice();
};
$("mute").onclick = () => {
  muted = !muted;
  stream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  socket.emit("muted", muted);
  $("mute").textContent = muted ? "Mikrofonu aç" : "Mikrofonu kapat";
};
$("deafen").onclick = () => {
  deafened = !deafened;
  peers.forEach((p) => (p.audio.muted = deafened));
  $("deafen").textContent = deafened ? "Sesi aç" : "Sesi kapat";
};
async function makePeer(id) {
  if (peers.has(id)) return peers.get(id);
  const { iceServers } = await config;
  if (
    !stream ||
    !state.users.some(
      (u) => u.id === id && u.voice && u.voiceRoom === voiceRoom,
    )
  )
    return null;
  if (peers.has(id)) return peers.get(id);
  const pc = new RTCPeerConnection({ iceServers });
  const audio = document.createElement("audio");
  audio.autoplay = true;
  audio.muted = deafened;
  document.body.append(audio);
  const video = node("video");
  video.autoplay = true;
  video.controls = true;
  video.muted = true;
  video.playsInline = true;
  $("screens").append(video);
  const peer = { pc, audio, video, candidates: [] };
  peers.set(id, peer);
  stream.getTracks().forEach((track) => pc.addTrack(track, stream));
  if (me < id) {
    peer.sender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
    if (display) await peer.sender.replaceTrack(display);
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
      video.srcObject = new MediaStream([e.track]);
      video.hidden = !state.users.find((u) => u.id === id)?.sharing;
      return;
    }
    audio.srcObject = new MediaStream([e.track]);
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
    (u) => u.voice && u.voiceRoom === voiceRoom && u.id !== me,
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
socket.on("signal", async ({ from, data }) => {
  try {
    if (!stream) return;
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
        if (display) await peer.sender.replaceTrack(display);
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
      else peer.candidates.push(data.candidate);
    }
  } catch {
    $("voice-status").textContent =
      "Ses bağlantısı kurulamadı. Ayrılıp tekrar katılabilirsin.";
  }
});
document.addEventListener("click", () =>
  peers.forEach((p) => {
    if (p.audio.paused && p.audio.srcObject) p.audio.play().catch(() => {});
  }),
);
$("invite").onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    toast("Davet bağlantısı kopyalandı.");
  } catch {
    toast("Adres çubuğundaki bağlantıyı arkadaşlarına gönderebilirsin.");
  }
};
window.addEventListener("beforeunload", () => stopVoice(false));

let display;
function endShare() {
  if (!display) return;
  display.stop();
  display = null;
  peers.forEach((p) => p.sender?.replaceTrack(null).catch(() => {}));
  if (socket.connected) socket.emit("sharing", false);
  $("share").textContent = "Ekran paylaş";
  $("voice-status").textContent = "";
}
$("share").onclick = async () => {
  if (display) return endShare();
  const height = Number($("quality").value);
  const version = generation;
  $("share").disabled = true;
  try {
    const media = await navigator.mediaDevices.getDisplayMedia({
      video: {
        height: { ideal: height, max: height },
        width: { ideal: (height * 16) / 9, max: (height * 16) / 9 },
        frameRate: { ideal: 60, max: 60 },
      },
      audio: false,
    });
    const track = media.getVideoTracks()[0];
    if (version !== generation || !stream) {
      track.stop();
      return;
    }
    display = track;
    track.onended = endShare;
    await Promise.all(
      [...peers.values()].map((p) => p.sender?.replaceTrack(track)),
    );
    if (display !== track) return;
    socket.emit("sharing", true);
    $("share").textContent = "Yayını durdur";
    const settings = track.getSettings();
    $("voice-status").textContent =
      "Yakalama · " +
      settings.width +
      " × " +
      settings.height +
      " · " +
      Math.round(settings.frameRate || 0) +
      " FPS";
  } catch {
    endShare();
    toast("Paylaşım iptal edildi veya cihaz desteklemiyor.");
  } finally {
    $("share").disabled = false;
  }
};
$("noise").onchange = async () => {
  try {
    await stream?.getAudioTracks()[0].applyConstraints({
      noiseSuppression: $("noise").checked,
      echoCancellation: true,
    });
  } catch {
    toast("Ses ayarı uygulanamadı.");
  }
};
