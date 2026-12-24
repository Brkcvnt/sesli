export function channelGroup(parent, key, heading) {
  const details = document.createElement("details"), summary = document.createElement("summary"), body = document.createElement("div");
  details.className = "channel-category"; summary.append(heading);
  try { details.open = localStorage.getItem("sesli:category:" + key) !== "closed"; } catch { details.open = true; }
  summary.onclick = event => {
    if (event.target.closest("button")) return;
    try { localStorage.setItem("sesli:category:" + key, details.open ? "closed" : "open"); } catch {}
  };
  details.append(summary, body); parent.append(details); return body;
}

export function editChannel(socket, channel, server) {
  const $ = id => document.getElementById(id);
  $("channel-name").value = channel.name; $("channel-category").value = channel.category || ""; $("channel-private").checked = !!channel.private;
  $("channel-error").textContent = "";
  $("channel-form").onsubmit = async event => {
    event.preventDefault(); const button = event.submitter; button.disabled = true;
    try {
      const result = await socket.timeout(5000).emitWithAck("channelSettings", { server, id: channel.id, name: $("channel-name").value, category: $("channel-category").value, private: $("channel-private").checked });
      if (result.error) throw Error(result.error); $("channel-dialog").close();
    } catch (error) { $("channel-error").textContent = error.message; } finally { button.disabled = false; }
  };
  $("channel-dialog").showModal();
}
