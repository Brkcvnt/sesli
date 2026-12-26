import { on } from "./limits.js";

export async function moderation(io, db, users, { rooms, changeRooms, publish, publishServers, canManage, canModerate }) {
  await db.exec(`CREATE TABLE IF NOT EXISTS server_profiles(
    server TEXT REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT REFERENCES accounts(name) ON DELETE CASCADE,
    nickname TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '',
    muted BIGINT NOT NULL DEFAULT 0, deafened BIGINT NOT NULL DEFAULT 0, PRIMARY KEY(server,name));
    CREATE TABLE IF NOT EXISTS server_bans(
    server TEXT REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT REFERENCES accounts(name) ON DELETE CASCADE, PRIMARY KEY(server,name));`);
  const banned = async (server, name) => !!await db.prepare("SELECT 1 FROM server_bans WHERE server=? AND name=?").get(server, name);
  async function decorate(user) {
    const server = user.server;
    const value = await db.prepare("SELECT * FROM server_profiles WHERE server=? AND name=?").get(server, user.name);
    if (user.server === server) Object.assign(user, { nickname: value?.nickname || "", serverAvatar: value?.avatar || "", serverMuted: !!value?.muted, serverDeafened: !!value?.deafened });
    return user;
  }
  async function evict(server, name) {
    for (const user of users.values()) if (user.server === server && user.name === name) {
      const socket = io.sockets.sockets.get(user.id);
      if (user.room) socket?.leave(user.room);
      socket?.leave("server:" + server); socket?.join("server:community");
      Object.assign(user, { server: "community", room: null, voice: false, voiceRoom: null, sharing: false, muted: false });
      await decorate(user); socket?.emit("serverClosed");
    }
    await publishServers(name); publish(server); publish("community");
  }
  io.on("connection", socket => {
    on(socket, "serverBans", async (_request, ack) => {
      const actor = users.get(socket.id);
      if (!actor || typeof ack !== "function") return;
      if (!await canModerate(actor.server, actor.name)) return ack({ error: "Moderasyon yetkin yok." });
      ack({ server: actor.server, names: (await db.prepare("SELECT name FROM server_bans WHERE server=? ORDER BY name").all(actor.server)).map(row => row.name) });
    });
    on(socket, "channelSettings", async (request, ack) => {
      const actor = users.get(socket.id);
      if (!actor || typeof ack !== "function") return;
      if (request?.server !== actor.server) return ack({ error: "Sunucu değişti. Menüyü yeniden aç." });
      const room = rooms.find(room => room.id === request?.id && room.server === actor.server);
      if (!room || !await canModerate(actor.server, actor.name)) return ack({ error: "Kanal yönetme yetkin yok." });
      if (typeof request.name !== "string" || !request.name.trim() || request.name.trim().length > 32 || typeof request.category !== "string" || request.category.trim().length > 32 || typeof request.private !== "boolean") return ack({ error: "Geçersiz kanal ayarı." });
      if (rooms.some(other => other.server === room.server && other.id !== room.id && other.name === request.name.trim())) return ack({ error: "Bu kanal adı zaten kullanılıyor." });
      if (request.private && !rooms.some(other => other.server === room.server && other.kind === room.kind && other.id !== room.id && !other.private)) return ack({ error: "Sunucuda herkese açık en az bir metin ve ses kanalı kalmalı." });
      await changeRooms(async () => {
        if (!rooms.includes(room) || request.private && !rooms.some(other => other.server === room.server && other.kind === room.kind && other.id !== room.id && !other.private)) throw Error("Kanal durumu değişti.");
        return db.prepare("UPDATE rooms SET name=?,category=?,private=? WHERE id=?").run(request.name.trim(), request.category.trim(), Number(request.private), room.id);
      });
      if (room.private) for (const user of users.values()) if ((user.room === room.id || user.voiceRoom === room.id) && !await canModerate(room.server, user.name)) {
        if (user.room === room.id) { io.sockets.sockets.get(user.id)?.leave(room.id); user.room = null; io.to(user.id).emit("closed"); }
        if (user.voiceRoom === room.id) { Object.assign(user, { voice: false, voiceRoom: null, sharing: false }); io.to(user.id).emit("voiceClosed"); }
      }
      publish(room.server); ack({});
    });
    on(socket, "userCard", async (request, ack) => {
      const actor = users.get(socket.id);
      if (!actor || typeof ack !== "function" || typeof request?.name !== "string" || request.name.length > 24) return;
      if (request.server !== actor.server) return ack({ error: "Sunucu değişti. Menüyü yeniden aç." });
      const profile = await db.prepare("SELECT name,avatar,status FROM accounts WHERE name=?").get(request.name);
      const member = actor.server === "community"
        ? [...users.values()].some(user => user.server === actor.server && user.name === request.name)
          || await db.prepare("SELECT 1 FROM friendships WHERE accepted=1 AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))").get(actor.name, request.name, request.name, actor.name)
          || await db.prepare("SELECT 1 FROM messages m JOIN rooms r ON r.id=m.room WHERE r.server='community' AND r.private=0 AND m.name=? LIMIT 1").get(request.name)
        : await db.prepare("SELECT 1 FROM server_members WHERE server=? AND name=?").get(actor.server, request.name);
      if (!profile || !member) return ack({ error: "Kullanıcı bu sunucuda bulunamadı." });
      const owner = await db.prepare("SELECT owner FROM servers WHERE id=?").get(actor.server);
      const role = owner?.owner === profile.name ? "owner" : await canModerate(actor.server, profile.name) ? "moderator" : "member";
      const manager = !!await canManage(actor.server, actor.name);
      const moderator = !!await canModerate(actor.server, actor.name);
      const details = await db.prepare("SELECT nickname,avatar,muted,deafened FROM server_profiles WHERE server=? AND name=?").get(actor.server, profile.name);
      ack({ ...profile, id: profile.name, nickname: details?.nickname || "", serverAvatar: details?.avatar || "", serverMuted: !!details?.muted, serverDeafened: !!details?.deafened, role, voiceRoom: [...users.values()].find(user => user.server === actor.server && user.name === profile.name && user.voice)?.voiceRoom || null,
        canManage: manager, canModerate: moderator && profile.name !== actor.name && role !== "owner" && (manager || role !== "moderator") });
    });
    on(socket, "moderate", async (request, ack) => {
      const actor = users.get(socket.id);
      if (!actor || typeof ack !== "function") return;
      if (request?.server !== actor.server) return ack({ error: "Sunucu değişti. Menüyü yeniden aç." });
      if (typeof request?.name !== "string" || request.name.length > 24 || !["mute", "deafen", "move", "kick", "ban", "unban", "profile"].includes(request.action)) return ack({ error: "Geçersiz moderasyon işlemi." });
      const server = actor.server, name = request.name, manager = !!await canManage(server, actor.name);
      const owner = await db.prepare("SELECT owner FROM servers WHERE id=?").get(server);
      if (actor.name === name || owner?.owner === name || !await canModerate(server, actor.name) || (!manager && await canModerate(server, name))) return ack({ error: "Bu kullanıcıyı yönetme yetkin yok." });
      const member = server === "community" ? await db.prepare("SELECT 1 FROM accounts WHERE name=?").get(name) : await db.prepare("SELECT 1 FROM server_members WHERE server=? AND name=?").get(server, name);
      if (request.action !== "unban" && !member) return ack({ error: "Sunucu üyesi bulunamadı." });
      if (["kick", "ban", "unban"].includes(request.action) && server === "community") return ack({ error: "Ortak başlangıç alanında atma/yasaklama yapılamaz." });
      if (request.action === "unban") {
        await db.prepare("DELETE FROM server_bans WHERE server=? AND name=?").run(server, name); return ack({});
      }
      if (request.action === "kick" || request.action === "ban") {
        await db.transaction(async () => {
          if (request.action === "ban") await db.prepare("INSERT INTO server_bans VALUES(?,?) ON CONFLICT DO NOTHING").run(server, name);
          await db.prepare("DELETE FROM server_members WHERE server=? AND name=?").run(server, name);
          await db.prepare("DELETE FROM server_invitations WHERE server=? AND recipient=?").run(server, name);
          await db.prepare("UPDATE account_settings SET last_server='community' WHERE name=? AND last_server=?").run(name, server);
        });
        await evict(server, name); return ack({});
      }
      if (request.action === "move") {
        const room = rooms.find(room => room.id === request.room && room.server === server && room.kind === "voice");
        if (!room || (room.private && !await canModerate(server, name))) return ack({ error: "Geçerli ve erişilebilir bir ses kanalı seç." });
        const targets = [...users.values()].filter(user => user.server === server && user.name === name && user.voice);
        if (!targets.length) return ack({ error: "Kullanıcı ses kanalında değil." });
        const count = [...users.values()].filter(user => user.voice && user.voiceRoom === room.id && user.name !== name).length;
        if (count + targets.length > 8) return ack({ error: "Hedef ses odası dolu." });
        for (const user of targets) { user.voiceRoom = room.id; user.sharing = false; io.to(user.id).emit("voiceMoved", room.id); }
        publish(server); return ack({});
      }
      if (request.action === "profile") {
        if (typeof request.nickname !== "string" || request.nickname.trim().length > 32 || typeof request.avatar !== "string" || request.avatar.length > 64000 || (request.avatar && (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(request.avatar) || Buffer.from(request.avatar.split(",")[1], "base64").subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"))) return ack({ error: "Geçersiz sunucu profili. Avatar küçük bir PNG olmalı." });
        await db.prepare(`INSERT INTO server_profiles(server,name,nickname,avatar) VALUES(?,?,?,?) ON CONFLICT(server,name) DO UPDATE SET nickname=excluded.nickname,avatar=excluded.avatar`).run(server, name, request.nickname.trim(), request.avatar);
      } else {
        if (typeof request.enabled !== "boolean") return ack({ error: "Geçersiz ses durumu." });
        const column = request.action === "mute" ? "muted" : "deafened";
        await db.prepare(`INSERT INTO server_profiles(server,name,${column}) VALUES(?,?,?) ON CONFLICT(server,name) DO UPDATE SET ${column}=excluded.${column}`).run(server, name, Number(request.enabled));
      }
      for (const user of users.values()) if (user.server === server && user.name === name) await decorate(user);
      publish(server); ack({});
    });
  });
  return { banned, decorate };
}
