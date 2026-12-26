// @ts-check
import { on } from "./limits.js";
import { validSignal } from "./signaling.js";

/** @param {import("./contracts.js").ModuleContext} context */
export function voice(context) {
  const { io, users, rooms, canModerate, moderationTools, publish } = context;
  io.on("connection", socket => {
    const descriptions = new Map();
    on(socket, "voice", async (enabled, ack) => {
      const user = users.get(socket.id);
      if (!user?.room) return;
      await moderationTools.decorate(user);
      const target = rooms.find(room => room.id === enabled && room.server === user.server);
      if (enabled && target?.private && !await canModerate(user.server, user.name)) return typeof ack === "function" && ack({ error: "Bu özel ses kanalına erişimin yok." });
      if (
        enabled !== false &&
        !rooms.some(
          (r) =>
            r.kind === "voice" && r.id === enabled && r.server === user.server,
        )
      ) {
        if (typeof ack === "function") ack({ error: "Ses kanalı bulunamadı." });
        return;
      }
      if (
        enabled &&
        [...users.values()].filter((u) => u.voiceRoom === enabled && u.voice)
          .length >= 8 &&
        user.voiceRoom !== enabled
      )
        return (
          typeof ack === "function" &&
          ack({ error: "Ses odası dolu (8 kişi)." })
        );
      user.sharing = false;
      user.voiceRoom = enabled || null;
      user.voice = !!enabled;
      user.muted = false;
      typeof ack === "function" && ack({ ok: true });
      publish(user.server);
    });
    on(socket, "sharing", (value) => {
      const user = users.get(socket.id);
      if (user?.voice) {
        user.sharing = value === true;
        io.to("server:" + user.server).emit("userUpdate", {
          id: user.id,
          sharing: user.sharing,
        });
      }
    });
    on(socket, "muted", (value) => {
      const user = users.get(socket.id);
      if (user?.voice) {
        user.muted = value === true;
        io.to("server:" + user.server).emit("userUpdate", {
          id: user.id,
          muted: user.muted,
        });
      }
    });
    on(socket, "watching", (payload) => {
      if (typeof payload?.to !== "string" || payload.to.length > 64 || typeof payload.enabled !== "boolean") return;
      const a = users.get(socket.id), b = users.get(payload.to);
      if (!(a?.voice && b?.voice && !a.serverDeafened && !b.serverDeafened && a.server === b.server && a.voiceRoom === b.voiceRoom)) return;
      io.to(b.id).emit("watching", { from: a.id, enabled: payload.enabled });
    });
    on(socket, "signal", (payload) => {
      if (!payload || typeof payload.to !== "string" || payload.to.length > 64 || !validSignal(payload.data)) return;
      const a = users.get(socket.id),
        b = users.get(payload.to);
      if (!(a?.voice && b?.voice && !a.serverDeafened && !b.serverDeafened && a.server === b.server && a.voiceRoom === b.voiceRoom)) return;
      if (payload.data.description) {
        const now = Date.now(), key = `${a.id}:${b.id}`;
        if (now - (descriptions.get(key) || 0) < 500) return;
        if (descriptions.size >= 64) descriptions.delete(descriptions.keys().next().value);
        descriptions.set(key, now);
      }
      io.to(b.id).emit("signal", { from: a.id, data: payload.data, serverMuted: !!a.serverMuted });
    });
  });
}
