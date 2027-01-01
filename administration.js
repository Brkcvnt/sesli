import { rateLimit } from "express-rate-limit";
import { trustedOrigin, deleteAccountData } from "./accounts.js";

export async function administration(app, file, { db, io, users, rooms, changeRooms, publish, publishServers, social, moderationTools }) {
  const configured = process.env.SESLI_OWNER_ACCOUNT;
  if (configured) {
    const account = await db.prepare("SELECT name FROM accounts WHERE lower(name)=lower(?)").get(configured);
    const pinned = await db.prepare("SELECT name FROM instance_owner WHERE slot=1").get();
    // Bind only an existing account. Never grant this role to the first signup.
    if (!account || pinned && pinned.name !== account.name) throw Error("SESLI_OWNER_ACCOUNT mevcut ve sabitlenmiş bir hesap olmalı.");
    await db.prepare("INSERT INTO instance_owner(slot,name) VALUES(1,?) ON CONFLICT DO NOTHING").run(account.name);
  }
  const owner = async name => !!name && !!await db.prepare("SELECT 1 FROM instance_owner WHERE slot=1 AND name=?").get(name);
  app.get("/api/admin/access", async (req, res) => {
    res.set("Cache-Control", "no-store").json({ allowed: await owner(app.locals.identity(req)) });
  });
  app.use("/api/admin", async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!await owner(app.locals.identity(req))) return res.status(403).json({ error: "Bu panel yalnızca uygulama sahibine açık." });
    if (req.method !== "GET" && (!trustedOrigin(req) || req.headers["sec-fetch-site"] === "cross-site" || !req.is("application/json")))
      return res.sendStatus(403);
    next();
  }, rateLimit({ windowMs: 60000, limit: 60, message: { error: "Biraz yavaşla; tekrar dene." } }));
  app.get("/api/admin", async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.slice(0, 24).toLowerCase() : "";
    const accounts = await db.prepare("SELECT name,status,suspended FROM accounts WHERE lower(name) LIKE ? ORDER BY lower(name) LIMIT 100").all("%" + search.replace(/[\\%_]/g, "") + "%");
    res.json({ owner: app.locals.identity(req), accounts, servers: await db.prepare("SELECT id,name,owner FROM servers ORDER BY name LIMIT 1000").all(), rooms });
  });
  app.get("/api/admin/messages/:room", async (req, res) => {
    if (!rooms.some(room => room.id === req.params.room && room.kind === "text")) return res.sendStatus(404);
    res.json({ messages: (await db.prepare("SELECT id,name,body,time FROM messages WHERE room=? ORDER BY time DESC,id DESC LIMIT 100").all(req.params.room)).reverse() });
  });
  app.post("/api/admin", async (req, res) => {
    const request = req.body || {}, name = typeof request.name === "string" && request.name.length <= 24
      ? (await db.prepare("SELECT name FROM accounts WHERE lower(name)=lower(?)").get(request.name))?.name : null;
    const fail = error => res.status(400).json({ error });
    const finish = () => res.json({ ok: true });
    if (["suspend", "restore", "disconnect", "deleteAccount"].includes(request.action)) {
      if (!name || await owner(name)) return fail("Bu hesap üzerinde işlem yapılamaz.");
      if (request.confirm !== name) return fail("İşlem için kullanıcı adını doğrula.");
      if (request.action === "deleteAccount") {
        const result = await deleteAccountData(db, name, /^postgres(?:ql)?:\/\//.test(file));
        if (result.error) return fail(result.error);
        for (const id of io.sockets.adapter.rooms.get("account:" + name) || []) {
          const socket = io.sockets.sockets.get(id);
          if (socket) socket.data.accountDeleted = true;
        }
        for (const message of result.messages) io.to(message.room).emit("messageChanged", { id: message.id, body: null });
      } else if (request.action !== "disconnect") {
        await db.prepare("UPDATE accounts SET suspended=? WHERE name=?").run(Number(request.action === "suspend"), name);
      }
      await app.locals.revokeAccount(name, request.action === "suspend");
      io.in("account:" + name).disconnectSockets(true);
      await social.publish(name);
      return finish();
    }
    if (request.action === "deleteMessage" || request.action === "clearMessages") {
      const room = rooms.find(room => room.id === request.room && room.kind === "text");
      if (!room) return fail("Kanal bulunamadı.");
      if (request.action === "clearMessages" && request.confirm !== room.name) return fail("Kanal adını doğrula.");
      const removed = request.action === "clearMessages" ? await db.prepare("SELECT id FROM messages WHERE room=?").all(room.id)
        : await db.prepare("SELECT id FROM messages WHERE room=? AND id=?").all(room.id, typeof request.id === "string" ? request.id.slice(0, 64) : "");
      await db.transaction(async () => { for (const row of removed) await db.prepare("DELETE FROM messages WHERE id=? AND room=?").run(row.id, room.id); });
      for (const row of removed) io.to(room.id).emit("messageChanged", { id: row.id, body: null });
      return finish();
    }
    const server = typeof request.server === "string" && request.server.length <= 64
      ? await db.prepare("SELECT id,name,owner FROM servers WHERE id=?").get(request.server) : null;
    if (!server) return fail("Sunucu bulunamadı.");
    if (request.action === "deleteServer") {
      if (server.id === "community" || request.confirm !== server.name) return fail("Sunucu adını doğrula. Ortak topluluk silinemez.");
      const members = await db.prepare("SELECT name FROM server_members WHERE server=?").all(server.id);
      await changeRooms(() => db.prepare("DELETE FROM servers WHERE id=?").run(server.id));
      for (const user of users.values()) if (user.server === server.id) {
        const socket = io.sockets.sockets.get(user.id);
        if (user.room) socket?.leave(user.room);
        socket?.leave("server:" + server.id); socket?.join("server:community");
        Object.assign(user, { server: "community", room: null, voice: false, voiceRoom: null, sharing: false, muted: false });
        socket?.emit("serverClosed");
      }
      for (const member of members) await publishServers(member.name);
      publish("community");
      return finish();
    }
    if (!name || await owner(name) || name === server.owner) return fail("Sunucunun başka bir üyesini seç.");
    const member = server.id === "community" || await db.prepare("SELECT 1 FROM server_members WHERE server=? AND name=?").get(server.id, name);
    if (request.action === "unban") {
      await db.prepare("DELETE FROM server_bans WHERE server=? AND name=?").run(server.id, name);
    } else if (!member) return fail("Sunucu üyesi bulunamadı.");
    else if (request.action === "role" && server.id !== "community" && ["member", "moderator"].includes(request.role)) {
      if (request.role === "member") {
        await db.prepare("DELETE FROM server_roles WHERE server=? AND name=?").run(server.id, name);
        for (const user of users.values()) if (user.name === name && user.server === server.id) {
          if (rooms.some(room => room.private && (room.id === user.room || room.id === user.voiceRoom))) {
            if (user.room) io.sockets.sockets.get(user.id)?.leave(user.room);
            Object.assign(user, { room: null, voice: false, voiceRoom: null, sharing: false });
            io.to(user.id).emit("closed"); io.to(user.id).emit("voiceClosed");
          }
        }
      } else await db.prepare("INSERT INTO server_roles VALUES(?,?,'moderator') ON CONFLICT DO NOTHING").run(server.id, name);
    } else if (["mute", "deafen"].includes(request.action) && typeof request.enabled === "boolean") {
      const column = request.action === "mute" ? "muted" : "deafened";
      await db.prepare(`INSERT INTO server_profiles(server,name,${column}) VALUES(?,?,?) ON CONFLICT(server,name) DO UPDATE SET ${column}=excluded.${column}`).run(server.id, name, Number(request.enabled));
      for (const user of users.values()) if (user.name === name && user.server === server.id) await moderationTools.decorate(user);
    } else if (["kick", "ban"].includes(request.action) && server.id !== "community") {
      await db.transaction(async () => {
        if (request.action === "ban") await db.prepare("INSERT INTO server_bans VALUES(?,?) ON CONFLICT DO NOTHING").run(server.id, name);
        await db.prepare("DELETE FROM server_members WHERE server=? AND name=?").run(server.id, name);
        await db.prepare("DELETE FROM server_invitations WHERE server=? AND recipient=?").run(server.id, name);
        await db.prepare("UPDATE account_settings SET last_server='community' WHERE name=? AND last_server=?").run(name, server.id);
      });
      // Revoke sessions so every device leaves the removed server immediately.
      await app.locals.revokeAccount(name);
      io.in("account:" + name).disconnectSockets(true);
    } else if (request.action !== "unban") return fail("Geçersiz yönetim işlemi.");
    await publishServers(name); publish(server.id);
    return finish();
  });
}
