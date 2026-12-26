export function mentioned(body, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?:^|[^\\p{L}\\p{N}_])@" + escaped + "(?![\\p{L}\\p{N}_])", "iu").test(body);
}
export function messageIndicators({ socket, preferences, read, render }) {
  const badges = new Map(), seen = new Set();
  const key = (server, room) => server + ":" + room;
  function mark() { const { serverId, room } = read(); badges.delete(key(serverId, room)); render(); }
  const checkbox = document.getElementById("mention-notifications"); checkbox.checked = preferences.value.notifications;
  checkbox.onchange = async () => {
    if (checkbox.checked) {
      try { checkbox.checked = "Notification" in window && await Notification.requestPermission() === "granted"; }
      catch { checkbox.checked = false; }
    }
    preferences.value.notifications = checkbox.checked; preferences.save();
  };
  socket.on("messageNotice", notice => {
    if (seen.has(notice.id)) return;
    seen.add(notice.id); if (seen.size > 500) seen.delete(seen.values().next().value);
    const { serverId, room } = read();
    if (serverId === notice.server && room === notice.room && !document.hidden) return;
    const id = key(notice.server, notice.room), value = badges.get(id) || { count: 0, mention: false };
    value.count = Math.min(99, value.count + 1); value.mention ||= notice.mention; badges.set(id, value); render();
    if (notice.mention && preferences.value.notifications && "Notification" in window && Notification.permission === "granted") {
      try { const n = new Notification("Sesli · Senden bahsedildi", { body: notice.name + " bir kanalda senden bahsetti.", tag: id }); n.onclick = () => { window.focus(); n.close(); }; } catch { /* Some embedded browsers expose an unavailable Notification constructor. */ }
    }
  });
  window.addEventListener("focus", mark);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) mark(); });
  return { get: (server, room) => badges.get(key(server, room)), mark, mentioned };
}
