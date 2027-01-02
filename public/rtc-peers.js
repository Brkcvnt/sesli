export function rtcPeers({ $, node, peers, router, audioPrefs, socket, getConfig, toast, applyAudio, screenAudioFor, closePeer, refreshShare, read }) {
  function updateScreen(peer, id) {
    const sharing = !!read().state.users.find((u) => u.id === id)?.sharing;
    if (!sharing && peer.watching) {
      peer.watching = false;
      socket.emit("watching", { to: id, enabled: false });
    }
    peer.card.hidden = !sharing;
    peer.card.classList.toggle("watching", sharing && peer.watching);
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
      !read().stream ||
      read().state.users.find(user => user.id === read().me)?.serverDeafened ||
      !read().state.users.some(
        (u) => u.id === id && u.voice && !u.serverDeafened && u.voiceRoom === read().voiceRoom,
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
    const watch = node("button", "", "Yayını izle");
    heading.append(node("strong", "", read().state.users.find((u) => u.id === id)?.name || "Yayın"), watch);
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
    const peer = { pc, audio, video, card, watch, screenAudio, watching: false, candidates: [] };
    watch.onclick = () => {
      peer.watching = !peer.watching;
      updateScreen(peer, id);
      socket.emit("watching", { to: id, enabled: peer.watching });
    };
    peers.set(id, peer);
    const isolated = audioPrefs.person(read().state.users.find(user => user.id === id)?.name || "").deafened;
    read().stream.getTracks().forEach((track) => peer.micSender = isolated ? pc.addTransceiver("audio", { direction: "sendrecv", streams: [read().stream] }).sender : pc.addTrack(track, read().stream));
    if (read().me < id) {
      peer.sender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
      peer.screenSender = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      if (read().display) await peer.sender.replaceTrack(read().display);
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
        router.attach(id, read().state.users.find(user => user.id === id)?.name || id, peer.screenStream, "screen", peer.watching).then(() => { if (peers.get(id) === peer) updateScreen(peer, id); else router.remove(id); }).catch(error => toast(error.message));
        updateScreen(peer, id);
        return;
      }
      audio.srcObject = new MediaStream([e.track]);
      router.attach(id, read().state.users.find(user => user.id === id)?.name || id, audio.srcObject, "voice").then(() => { if (peers.get(id) === peer) applyAudio(); else router.remove(id); }).catch(error => toast(error.message));
      audio.play().catch(() => toast("Sesi başlatmak için sayfaya tıkla."));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") { socket.emit("watching", { to: id, enabled: peer.watching }); refreshShare(); }
      if (pc.connectionState === "failed")
        $("voice-status").textContent =
          "Bir ses bağlantısı kurulamadı. Farklı ağlarda TURN sunucusu gerekebilir.";
    };
    refreshShare();
    return peer;
  }
  async function syncPeers() {
    const self = read().state.users.find((u) => u.id === read().me);
    const others = read().state.users.filter(
      (u) => u.voice && !u.serverDeafened && !self?.serverDeafened && u.voiceRoom === read().voiceRoom && u.id !== read().me,
    );
    const wanted = new Set(others.map((u) => u.id));
    peers.forEach((_p, id) => {
      if (!wanted.has(id) || !self?.voice) closePeer(id);
    });
    if (!read().stream || !self?.voice) return;
    for (const u of others) {
      if (read().me < u.id && !peers.has(u.id)) {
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
      if (!read().stream) return;
      const sender = read().state.users.find(user => user.id === from);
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
          if (read().display) await peer.sender.replaceTrack(read().display);
          if (screenAudioFor(from)) await peer.screenSender.replaceTrack(screenAudioFor(from));
        }
        for (const c of peer.candidates.splice(0)) await pc.addIceCandidate(c);
        if (data.description.type === "offer") {
          await pc.setLocalDescription(await pc.createAnswer());
          refreshShare();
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
  socket.on("watching", ({ from, enabled }) => {
    const peer = peers.get(from); if (!peer || typeof enabled !== "boolean") return;
    peer.remoteWatching = enabled; refreshShare();
  });
  return { updateScreen, syncPeers };
}
