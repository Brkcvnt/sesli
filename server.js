import { accounts } from "./accounts.js";
import { friends } from "./friends.js";
process.env.PUBLIC_URL ||= process.env.RENDER_EXTERNAL_URL || "";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

export function createApp(file = process.env.DB_FILE || "data/sesli.db") {
  const app = express();
  if (process.env.RENDER) app.set("trust proxy", 1);
  else if (process.env.PUBLIC_URL) app.set("trust proxy", "loopback");
  const server = createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 24000 });
  const db = accounts(app, io, file);
  server.on("close", () => db.close());

  if (
    !db
      .prepare("PRAGMA table_info(rooms)")
      .all()
      .some((c) => c.name === "kind")
  )
    db.exec("ALTER TABLE rooms ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'");
  db.exec(`CREATE TABLE IF NOT EXISTS servers(
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    owner TEXT REFERENCES accounts(name) ON DELETE SET NULL
  ); INSERT OR IGNORE INTO servers(id,name,owner) VALUES('community','Sesli Topluluğu',NULL);`);
  if (!db.prepare("PRAGMA table_info(servers)").all().some((c) => c.name === "invite")) {
    db.exec("BEGIN");
    try {
      db.exec("ALTER TABLE servers ADD COLUMN invite TEXT");
      for (const row of db.prepare("SELECT id FROM servers WHERE id<>'community'").all())
        db.prepare("UPDATE servers SET invite=? WHERE id=?").run(randomUUID(), row.id);
      db.exec("CREATE UNIQUE INDEX server_invite ON servers(invite)");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  db.exec(`CREATE TABLE IF NOT EXISTS server_members(
    server TEXT REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT REFERENCES accounts(name) ON DELETE CASCADE, PRIMARY KEY(server,name));
    INSERT OR IGNORE INTO server_members SELECT id,owner FROM servers WHERE owner IS NOT NULL;
    CREATE TABLE IF NOT EXISTS account_settings(
      name TEXT PRIMARY KEY REFERENCES accounts(name) ON DELETE CASCADE,
      noise INTEGER NOT NULL DEFAULT 1, quality INTEGER NOT NULL DEFAULT 720,
      share_audio INTEGER NOT NULL DEFAULT 0,
      last_server TEXT NOT NULL DEFAULT 'community' REFERENCES servers(id) ON DELETE SET DEFAULT);`);
  if (!db.prepare("PRAGMA table_info(rooms)").all().some((c) => c.name === "server")) {
    db.exec(`BEGIN;
      ALTER TABLE rooms RENAME TO old_rooms;
      CREATE TABLE rooms(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
        server TEXT NOT NULL DEFAULT 'community' REFERENCES servers(id) ON DELETE CASCADE,
        UNIQUE(server,name));
      INSERT INTO rooms(id,name,kind) SELECT id,name,kind FROM old_rooms;
      DROP TABLE old_rooms;
      COMMIT;`);
  }
  const rooms = [
    { id: "lounge", name: "genel", kind: "text", server: "community" },
    { id: "gaming", name: "oyun", kind: "text", server: "community" },
    { id: "focus", name: "çalışma", kind: "text", server: "community" },
    { id: "salon", name: "Sohbet Salonu", kind: "voice", server: "community" },
    { id: "game", name: "Oyun Odası", kind: "voice", server: "community" },
    ...db.prepare("SELECT * FROM rooms").all(),
  ];

  const users = new Map();
  const history = new Map(
    rooms.filter((r) => r.kind === "text").map((r) => [r.id, []]),
  );
  app.get("/api/config", (_req, res) =>
    res.json({
      iceServers: process.env.ICE_SERVERS
        ? JSON.parse(process.env.ICE_SERVERS)
        : [{ urls: "stun:stun.l.google.com:19302" }],
    }),
  );
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.use("/audio-vendor", express.static(fileURLToPath(new URL("./node_modules/@sapphi-red/web-noise-suppressor/dist", import.meta.url))));
  app.use("/downloads", (req,res,next)=>{
    res.set("Content-Disposition",'attachment; filename="Sesli.apk"');
    res.type("application/vnd.android.package-archive");
    next();
  });
  app.use(express.static(fileURLToPath(new URL("./public", import.meta.url))));
  const snapshot = (id) => ({
    server: id,
    rooms: rooms.filter((r) => r.server === id), users: [...users.values()].filter((u) => u.server === id),
  });
  const publish = (id) => io.to("server:" + id).emit("state", snapshot(id));
  const serverList = (name) => db.prepare(`SELECT s.* FROM servers s
    WHERE s.id='community' OR EXISTS(SELECT 1 FROM server_members m WHERE m.server=s.id AND m.name=?)`).all(name);
  const publishServers = (name) => io.to("account:" + name).emit("servers", serverList(name));
  const isMember = (id, name) => id === "community" || !!db.prepare("SELECT 1 FROM server_members WHERE server=? AND name=?").get(id, name);
  const settings = (name) => {
    const value = db.prepare("SELECT * FROM account_settings WHERE name=?").get(name);
    return { noise: value ? !!value.noise : true, quality: value?.quality || 720,
      shareAudio: !!value?.share_audio, server: value?.last_server || "community" };
  };
  const canManage = (id, name) =>
    db.prepare("SELECT 1 FROM servers WHERE id=? AND owner=?").get(id, name) ||
    (id === "community" && db.prepare("SELECT 1 FROM admins WHERE name=?").get(name));
  const social = friends(io, db, users, publishServers);
  io.on("connection", (socket) => {
    let lastMessage = 0;
    socket.on("register", (_, ack) => {
      const name = socket.data.name;
      if (typeof name !== "string" || !name.trim() || users.has(socket.id))
        return;
      users.set(socket.id, {
        id: socket.id,
        name: name.trim().slice(0, 24),
        room: null,
        server: "community",
        voice: false,
        muted: false,
      });
      socket.join("server:community");
      socket.join("account:" + name);
      typeof ack === "function" &&
        ack({
          id: socket.id,
          admin: !!db.prepare("SELECT 1 FROM admins WHERE name=?").get(name),
          state: { ...snapshot("community"), servers: serverList(name) },
          settings: settings(name),
          social: social.connected(socket),
        });
      publish("community");
    });
    socket.on("selectServer", (id, ack) => {
      const user = users.get(socket.id);
      if (!user || typeof ack !== "function") return;
      if (typeof id !== "string" || !isMember(id, socket.data.name) || !db.prepare("SELECT 1 FROM servers WHERE id=?").get(id))
        return ack({ error: "Sunucu bulunamadı." });
      const previous = user.server;
      if (user.room) socket.leave(user.room);
      socket.leave("server:" + previous);
      Object.assign(user, { server: id, room: null, voice: false, voiceRoom: null, sharing: false, muted: false });
      socket.join("server:" + id);
      db.prepare(`INSERT INTO account_settings(name,last_server) VALUES(?,?)
        ON CONFLICT(name) DO UPDATE SET last_server=excluded.last_server`).run(socket.data.name, id);
      ack({ state: { ...snapshot(id), servers: serverList(socket.data.name) } });
      if (previous !== id) publish(previous);
      publish(id);
    });
    socket.on("joinInvite", (invite, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const target = typeof invite === "string" && invite.length <= 128 &&
        db.prepare("SELECT id FROM servers WHERE invite=?").get(invite);
      if (!target) return ack({ error: "Davet bağlantısı geçersiz veya sunucu silinmiş." });
      try {
        db.prepare("INSERT OR IGNORE INTO server_members VALUES(?,?)").run(target.id, socket.data.name);
      } catch { return ack({ error: "Sunucu üyeliği kaydedilemedi." }); }
      publishServers(socket.data.name);
      ack({ id: target.id });
    });
    socket.on("leaveServer", (id, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const name = socket.data.name;
      if (typeof id !== "string" || id === "community" || !isMember(id, name)) return ack({ error: "Bu sunucudan ayrılamazsın." });
      if (db.prepare("SELECT 1 FROM servers WHERE id=? AND owner=?").get(id, name))
        return ack({ error: "Sunucu sahibi ayrılamaz; sunucuyu silme seçeneğini kullan." });
      db.exec("BEGIN");
      try {
        db.prepare("DELETE FROM server_members WHERE server=? AND name=?").run(id, name);
        db.prepare("DELETE FROM server_invitations WHERE server=? AND recipient=?").run(id, name);
        db.prepare("UPDATE account_settings SET last_server='community' WHERE name=? AND last_server=?").run(name, id);
        db.exec("COMMIT");
      } catch {
        db.exec("ROLLBACK");
        return ack({ error: "Sunucudan ayrılma kaydedilemedi." });
      }
      for (const user of users.values())
        if (user.name === name && user.server === id) {
          const target = io.sockets.sockets.get(user.id);
          if (user.room) target?.leave(user.room);
          target?.leave("server:" + id);
          target?.join("server:community");
          Object.assign(user, { server: "community", room: null, voice: false, voiceRoom: null, sharing: false, muted: false });
          target?.emit("serverClosed");
        }
      publishServers(name);
      social.publish(name);
      publish(id);
      publish("community");
      ack({});
    });
    socket.on("settings", (value, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      if (typeof value?.noise !== "boolean" || typeof value.shareAudio !== "boolean" || ![720,1080].includes(value.quality))
        return ack({ error: "Geçersiz ses veya yayın ayarı." });
      try {
        db.prepare(`INSERT INTO account_settings(name,noise,quality,share_audio) VALUES(?,?,?,?)
          ON CONFLICT(name) DO UPDATE SET noise=excluded.noise,quality=excluded.quality,share_audio=excluded.share_audio`)
          .run(socket.data.name, Number(value.noise), value.quality, Number(value.shareAudio));
      } catch { return ack({ error: "Kişisel ayarlar kaydedilemedi." }); }
      socket.to("account:" + socket.data.name).emit("settings", settings(socket.data.name));
      ack({});
    });
    socket.on("manageServer", (request, ack) => {
      if (typeof ack !== "function" || !users.has(socket.id)) return;
      const name = typeof request?.name === "string" ? request.name.trim() : "";
      if (request?.name !== undefined) {
        if (!name || name.length > 32) return ack({ error: "Sunucu adı 1–32 karakter olmalı." });
        const id = randomUUID();
        const defaults = [
          { id: randomUUID(), name: "genel", kind: "text", server: id },
          { id: randomUUID(), name: "Sohbet Salonu", kind: "voice", server: id },
        ];
        db.exec("BEGIN");
        try {
          db.prepare("INSERT INTO servers(id,name,owner,invite) VALUES(?,?,?,?)").run(id, name, socket.data.name, randomUUID());
          db.prepare("INSERT INTO server_members VALUES(?,?)").run(id, socket.data.name);
          for (const r of defaults)
            db.prepare("INSERT INTO rooms(id,name,kind,server) VALUES(?,?,?,?)").run(r.id, r.name, r.kind, id);
          db.exec("COMMIT");
        } catch {
          db.exec("ROLLBACK");
          return ack({ error: "Sunucu oluşturulamadı." });
        }
        rooms.push(...defaults);
        history.set(defaults[0].id, []);
        publishServers(socket.data.name);
        return ack({ id });
      }
      const id = request?.id;
      if (typeof id !== "string" || id === "community" || !canManage(id, socket.data.name))
        return ack({ error: "Bu sunucuyu silme yetkin yok." });
      const members = db.prepare(`SELECT name FROM server_members WHERE server=?
        UNION SELECT recipient AS name FROM server_invitations WHERE server=?`).all(id, id);
      try {
        if (!db.prepare("DELETE FROM servers WHERE id=?").run(id).changes)
          return ack({ error: "Sunucu bulunamadı." });
      } catch {
        return ack({ error: "Sunucu silinemedi." });
      }
      for (let i = rooms.length - 1; i >= 0; i--)
        if (rooms[i].server === id) {
          history.delete(rooms[i].id);
          rooms.splice(i, 1);
        }
      for (const u of users.values())
        if (u.server === id) {
          const client = io.sockets.sockets.get(u.id);
          if (u.room) client?.leave(u.room);
          client?.leave("server:" + id);
          client?.join("server:community");
          Object.assign(u, { room: null, server: "community", voice: false, voiceRoom: null, sharing: false, muted: false });
          client?.emit("serverClosed");
        }
      for (const member of members) {
        publishServers(member.name);
        social.publish(member.name);
      }
      publish("community");
      ack({});
    });
    socket.on("manage", (request, ack) => {
      if (typeof ack !== "function") return;
      const serverId = users.get(socket.id)?.server;
      if (!serverId || !canManage(serverId, socket.data.name))
        return ack("Yönetici yetkisi gerekli.");
      const name =
        typeof request?.name === "string" ? request.name.trim() : null;
      if (
        typeof name === "string" &&
        name.length &&
        name.length <= 32 &&
        ["text", "voice"].includes(request.kind) &&
        rooms.filter((r) => r.server === serverId).length < 50 &&
        !rooms.some((r) => r.server === serverId && r.name === name)
      ) {
        const id = randomUUID();
        db.prepare("INSERT INTO rooms(id,name,kind,server) VALUES(?,?,?,?)").run(
          id,
          name,
          request.kind,
          serverId,
        );
        rooms.push({ id, name, kind: request.kind, server: serverId });
        if (request.kind === "text") history.set(id, []);
      } else if (rooms.slice(5).some((r) => r.id === request?.id && r.server === serverId)) {
        const id = request.id;
        const target = rooms.find((r) => r.id === id);
        if (rooms.filter((r) => r.server === serverId && r.kind === target.kind).length === 1)
          return ack("Sunucudaki son metin veya ses kanalı silinemez.");
        db.prepare("DELETE FROM rooms WHERE id=?").run(id);
        rooms.splice(
          rooms.findIndex((r) => r.id === id),
          1,
        );
        history.delete(id);
        for (const u of users.values())
          if (u.room === id) {
            io.sockets.sockets.get(u.id)?.leave(id);
            u.room = null;

            io.to(u.id).emit("closed");
          }

        for (const u of users.values())
          if (u.voiceRoom === id) {
            Object.assign(u, {
              voice: false,
              voiceRoom: null,
              sharing: false,
              muted: false,
            });
            io.to(u.id).emit("voiceClosed");
          }
      } else return ack("Geçerli bir oda adı seç veya özel bir odayı sil.");
      publish(serverId);
      ack(null);
    });
    socket.on("join", (room, ack) => {
      const user = users.get(socket.id);
      if (!user) return;
      const target = rooms.find((r) => r.id === room && r.kind === "text" && r.server === user.server);
      if (!target)
        return typeof ack === "function" && ack(null);
      if (user.room) socket.leave(user.room);
      if (user.server !== target.server)
        Object.assign(user, { voice: false, voiceRoom: null, sharing: false, muted: false });
      user.server = target.server;
      user.room = room;
      socket.join(room);
      typeof ack === "function" && ack(history.get(room));
      publish(user.server);
    });
    socket.on("message", (body, ack) => {
      const user = users.get(socket.id);
      if (!user?.room || typeof body !== "string" || !body.trim()) return;
      if (Date.now() - lastMessage < 500)
        return (
          typeof ack === "function" &&
          ack({ error: "Biraz yavaşla; tekrar gönderebilirsin." })
        );
      lastMessage = Date.now();
      const msg = {
        id: randomUUID(),
        name: user.name,
        author: user.id,
        body: body.trim().slice(0, 2000),
        time: Date.now(),
      };
      const messages = history.get(user.room);
      messages.push(msg);
      if (messages.length > 100) messages.shift();
      io.to(user.room).emit("message", msg);
      typeof ack === "function" && ack({ ok: true });
    });
    socket.on("voice", (enabled, ack) => {
      const user = users.get(socket.id);
      if (!user?.room) return;
      if (
        enabled !== false &&
        !rooms.some((r) => r.kind === "voice" && r.id === enabled && r.server === user.server)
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
    socket.on("sharing", (value) => {
      const user = users.get(socket.id);
      if (user?.voice) {
        user.sharing = value === true;
        publish(user.server);
      }
    });
    socket.on("muted", (value) => {
      const user = users.get(socket.id);
      if (user?.voice) {
        user.muted = value === true;
        publish(user.server);
      }
    });
    socket.on("signal", (payload) => {
      if (!payload || typeof payload.to !== "string") return;
      const a = users.get(socket.id),
        b = users.get(payload.to);
      if (a?.voice && b?.voice && a.voiceRoom === b.voiceRoom)
        io.to(b.id).emit("signal", { from: a.id, data: payload.data });
    });
    socket.on("disconnect", () => {
      const id = users.get(socket.id)?.server;
      users.delete(socket.id);
      if (id) publish(id);
    });
  });
  return { server, io };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!process.env.PUBLIC_URL?.startsWith("https://") && !process.env.CI)
    throw Error("Uzak HTTPS adresi gerekli");
  const { server } = createApp();
  server.listen(
    Number(process.env.PORT) || 3000,
    process.env.PUBLIC_URL ? "0.0.0.0" : "127.0.0.1",
    () =>
      console.log(
        "Sesli hazır: http://localhost:" + (process.env.PORT || 3000),
      ),
  );
}
