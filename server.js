import { accounts, trustedOrigin } from "./accounts.js";
import { friends } from "./friends.js";
import { profiles } from "./profiles.js";
import { moderation } from "./moderation.js";
import { iceProvider } from "./turn.js";
import { releaseProvider } from "./updates.js";
import { on } from "./limits.js";
import { validSignal } from "./signaling.js";
process.env.PUBLIC_URL ||= process.env.RENDER_EXTERNAL_URL || "";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import compression from "compression";
import { cleanImage, reserveUpload } from "./uploads.js";
const version = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url)),
).version;

export async function createApp(
  file = process.env.DATABASE_URL || process.env.DB_FILE || "data/sesli.db",
) {
  const app = express();
  const latestRelease = releaseProvider();
  if (process.env.RENDER) app.set("trust proxy", 1);
  else if (process.env.PUBLIC_URL) app.set("trust proxy", "loopback");
  const server = createServer(app);
  app.use(compression());
  const io = new Server(server, { maxHttpBufferSize: 96 * 1024 });
  const db = await accounts(app, io, file);
  const lockAuthor = async name => {
    // Pair message writes with account deletion's parent-row lock.
    const lock = /^postgres(?:ql)?:\/\//.test(file) ? " FOR KEY SHARE" : "";
    if (!await db.prepare("SELECT name FROM accounts WHERE name=?" + lock).get(name)) throw Error("Hesap artık etkin değil.");
  };
  const closed = new Promise((resolve, reject) => {
    server.once("close", () => db.close().then(resolve, reject));
  });
  closed.catch(() => console.error("Veritabanı kapatılamadı."));

  if (!(await db.columns("rooms")).includes("kind"))
    await db.exec(
      "ALTER TABLE rooms ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'",
    );
  await db.exec(`CREATE TABLE IF NOT EXISTS servers(
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    owner TEXT REFERENCES accounts(name) ON DELETE SET NULL
  ); INSERT INTO servers(id,name,owner) VALUES('community','Sesli Topluluğu',NULL) ON CONFLICT DO NOTHING;`);
  if (!(await db.columns("servers")).includes("invite")) {
    await db.transaction(async () => {
      await db.exec("ALTER TABLE servers ADD COLUMN invite TEXT");
      for (const row of await db
        .prepare("SELECT id FROM servers WHERE id<>'community'")
        .all())
        await db
          .prepare("UPDATE servers SET invite=? WHERE id=?")
          .run(randomUUID(), row.id);
      await db.exec("CREATE UNIQUE INDEX server_invite ON servers(invite)");
    });
  }
  await db.exec(`CREATE TABLE IF NOT EXISTS server_members(
    server TEXT REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT REFERENCES accounts(name) ON DELETE CASCADE, PRIMARY KEY(server,name));
    INSERT INTO server_members SELECT id,owner FROM servers WHERE owner IS NOT NULL ON CONFLICT DO NOTHING;
    CREATE TABLE IF NOT EXISTS account_settings(
      name TEXT PRIMARY KEY REFERENCES accounts(name) ON DELETE CASCADE,
      noise BIGINT NOT NULL DEFAULT 1, quality BIGINT NOT NULL DEFAULT 720,
      share_audio BIGINT NOT NULL DEFAULT 0,
      last_server TEXT NOT NULL DEFAULT 'community' REFERENCES servers(id) ON DELETE SET DEFAULT);`);
  if (!(await db.columns("rooms")).includes("server")) {
    await db.transaction(async () => {
      await db.exec(`
      ALTER TABLE rooms RENAME TO old_rooms;
      CREATE TABLE rooms(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
        server TEXT NOT NULL DEFAULT 'community' REFERENCES servers(id) ON DELETE CASCADE,
        UNIQUE(server,name));
      INSERT INTO rooms(id,name,kind) SELECT id,name,kind FROM old_rooms;
      DROP TABLE old_rooms;`);
    });
  }
  const defaults = [
    { id: "lounge", name: "genel", kind: "text", server: "community" },
    { id: "gaming", name: "oyun", kind: "text", server: "community" },
    { id: "focus", name: "çalışma", kind: "text", server: "community" },
    { id: "salon", name: "Sohbet Salonu", kind: "voice", server: "community" },
    { id: "game", name: "Oyun Odası", kind: "voice", server: "community" },
  ];
  for (const room of defaults)
    await db
      .prepare(
        "INSERT INTO rooms(id,name,kind,server) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
      )
      .run(room.id, room.name, room.kind, room.server);
  for (const [column, definition] of [["category", "TEXT NOT NULL DEFAULT ''"], ["private", "BIGINT NOT NULL DEFAULT 0"]])
    if (!(await db.columns("rooms")).includes(column)) await db.exec(`ALTER TABLE rooms ADD COLUMN ${column} ${definition}`);
  const rooms = await db.prepare("SELECT * FROM rooms").all();
  await db.exec(`CREATE INDEX IF NOT EXISTS room_server ON rooms(server);
    CREATE INDEX IF NOT EXISTS member_name ON server_members(name);
    CREATE INDEX IF NOT EXISTS server_owner ON servers(owner);
    CREATE TABLE IF NOT EXISTS messages(
      id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      name TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, time BIGINT NOT NULL);
    CREATE INDEX IF NOT EXISTS message_room_time ON messages(room,time);
    CREATE TABLE IF NOT EXISTS attachments(
      message TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      filename TEXT NOT NULL, mime TEXT NOT NULL, content BYTEA NOT NULL);
    CREATE TABLE IF NOT EXISTS reactions(
      message TEXT REFERENCES messages(id) ON DELETE CASCADE,
      name TEXT REFERENCES accounts(name) ON DELETE CASCADE,
      emoji TEXT NOT NULL, PRIMARY KEY(message,name,emoji));`);

  const users = new Map();
  await db.exec(`CREATE TABLE IF NOT EXISTS server_roles(
    server TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role='moderator'),
    PRIMARY KEY(server,name), FOREIGN KEY(server,name) REFERENCES server_members(server,name) ON DELETE CASCADE);`);
  const profile = await profiles(io, db, users);
  const getIceServers = iceProvider();
  app.get("/api/updates", async (_req, res) => {
    res.set("Cache-Control", "public, max-age=60");
    try { res.json(await latestRelease()); }
    catch { res.status(503).json({ error: "Güncelleme bilgisi alınamadı. Biraz sonra tekrar dene." }); }
  });
  app.get("/api/config", async (req, res) => {
    const name = app.locals.identity(req);
    res.set("Cache-Control", "private, no-store");
    if (!name) return res.status(401).json({ error: "Giriş gerekli." });
    try {
      res.json({ iceServers: await getIceServers(name), version });
    } catch {
      res
        .status(503)
        .json({
          error: "TURN hizmetine ulaşılamıyor. Biraz sonra tekrar dene.",
        });
    }
  });
  app.get("/api/health", async (_req, res) => {
    try {
      await db.prepare("SELECT 1").get();
      res.json({ ok: true, version, storage: /^postgres(?:ql)?:\/\//.test(file) ? "postgresql" : "sqlite" });
    } catch { res.status(503).json({ ok: false }); }
  });
  app.use(
    "/audio-vendor",
    express.static(
      fileURLToPath(
        new URL(
          "./node_modules/@sapphi-red/web-noise-suppressor/dist",
          import.meta.url,
        ),
      ),
      { maxAge: "1d" },
    ),
  );
  app.use("/downloads", (req, res, next) => {
    if (req.path.endsWith(".apk")) {
      res.attachment("Sesli.apk");
      res.type("application/vnd.android.package-archive");
    }
    next();
  });
  app.use(
    express.static(fileURLToPath(new URL("./public", import.meta.url)), {
      maxAge: "5m",
      setHeaders(res, path) {
        if (path.endsWith(".html")) res.set("Cache-Control", "no-cache");
      },
    }),
  );
  let moderationTools;
  const snapshot = async (id) => ({
    server: id,
    rooms: rooms.filter((r) => r.server === id),
    users: (await Promise.all([...users.values()].filter((u) => u.server === id).map(user => moderationTools.decorate(user)))).filter(user => user.server === id).map(user => ({ ...user })),
  });
  const pendingStates = new Set();
  const publish = (id) => {
    if (pendingStates.has(id)) return;
    pendingStates.add(id);
    queueMicrotask(async () => {
      pendingStates.delete(id);
      try { io.to("server:" + id).emit("state", await snapshot(id)); } catch { console.error("Sunucu durumu gönderilemedi."); }
    });
  };
  const serverList = async (name) =>
    await db
      .prepare(
        `SELECT s.*,
    COALESCE((SELECT role FROM server_roles WHERE server=s.id AND name=?),'member') AS role FROM servers s
    WHERE (s.id='community' OR EXISTS(SELECT 1 FROM server_members m WHERE m.server=s.id AND m.name=?))
    AND NOT EXISTS(SELECT 1 FROM server_bans b WHERE b.server=s.id AND b.name=?)`,
      )
      .all(name, name, name);
  const publishServers = async (name) =>
    io.to("account:" + name).emit("servers", await serverList(name));
  const isMember = async (id, name) =>
    !(await moderationTools.banned(id, name)) && (id === "community" ||
    !!(await db
      .prepare("SELECT 1 FROM server_members WHERE server=? AND name=?")
      .get(id, name)));
  app.get("/api/attachment/:id", async (req, res) => {
    const name = app.locals.identity(req);
    const file = await db
      .prepare(
        `SELECT a.*,r.server FROM attachments a JOIN messages m ON m.id=a.message JOIN rooms r ON r.id=m.room WHERE a.message=?`,
      )
      .get(req.params.id);
    const attachmentRoom = file && await db.prepare("SELECT r.* FROM rooms r JOIN messages m ON m.room=r.id WHERE m.id=?").get(req.params.id);
    if (!name || !file || !(await isMember(file.server, name)) || (attachmentRoom?.private && !await canModerate(file.server, name)))
      return res.sendStatus(404);
    res.set("Cache-Control", "private, no-store");
    res.type(file.mime);
    if (file.mime === "application/octet-stream") res.attachment(file.filename);
    res.send(Buffer.from(file.content));
  });
  const uploadTimes = new Map();
  app.post(
    "/api/attachment/:room",
    (req, res, next) => {
      const name = app.locals.identity(req);
      if (!name || req.headers["sec-fetch-site"] === "cross-site" || !trustedOrigin(req)) return res.sendStatus(403);
      const time = Date.now();
      if (time - (uploadTimes.get(name) || 0) < 3000)
        return res
          .status(429)
          .json({ error: "Dosya göndermeden önce biraz bekle." });
      uploadTimes.set(name, time);
      setTimeout(() => {
        if (uploadTimes.get(name) === time) uploadTimes.delete(name);
      }, 3000).unref();
      next();
    },
    express.raw({ type: "application/octet-stream", limit: "2mb" }),
    async (req, res) => {
      const name = app.locals.identity(req);
      const room = rooms.find(
        (r) => r.id === req.params.room && r.kind === "text",
      );
      if (!room || !(await isMember(room.server, name)) || (room.private && !await canModerate(room.server, name)))
        return res.sendStatus(404);
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ error: "Boş dosya gönderilemez." });
      let filename;
      try {
        filename =
          decodeURIComponent(req.headers["x-file-name"] || "Dosya")
            .split(/[\\/]/)
            .at(-1)
            .replace(/[\x00-\x1f\x7f]/g, "")
            .slice(0, 160) || "Dosya";
      } catch {
        return res.status(400).json({ error: "Geçersiz dosya adı." });
      }
      let bytes = req.body;
      if (await db.prepare("SELECT 1 FROM accounts WHERE name=? AND upload_day=? AND upload_bytes>=?").get(name, Math.floor(Date.now()/86400000), 10 * 1024 * 1024))
        return res.status(429).json({ error: "Günlük dosya yükleme kotan doldu." });
      const mime =
        bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
          ? "image/png"
          : bytes.subarray(0, 3).toString("hex") === "ffd8ff"
            ? "image/jpeg"
            : "application/octet-stream";
      if (mime !== "application/octet-stream") {
        try {
          bytes = await cleanImage(bytes, mime);
        } catch (error) {
          if (error.status === 503) return res.set("Retry-After", "1").status(503).json({ error: "Görsel işleme meşgul. Biraz sonra tekrar dene." });
          return res.status(400).json({ error: "Görsel okunamadı veya güvenli boyutu aşıyor." });
        }
      }
      const message = {
        id: randomUUID(),
        name,
        author: name,
        body: filename,
        time: Date.now(),
        attachment: filename,
        room: room.id,
      };
      try {
        await db.transaction(async () => {
          if (/^postgres(?:ql)?:\/\//.test(file)) await db.prepare("SELECT id FROM servers WHERE id='community' FOR UPDATE").get();
          await lockAuthor(name);
          await reserveUpload(db, name, room.server, bytes.length);
          await db
            .prepare("INSERT INTO messages VALUES(?,?,?,?,?,?)")
            .run(message.id, room.id, name, name, filename, message.time);
          await db
            .prepare("INSERT INTO attachments VALUES(?,?,?,?)")
            .run(message.id, filename, mime, bytes);
          await db
            .prepare(
              "DELETE FROM messages WHERE room=? AND id NOT IN(SELECT id FROM messages WHERE room=? ORDER BY time DESC,id DESC LIMIT 100)",
            )
            .run(room.id, room.id);
        });
      } catch {
        return res.status(429).json({ error: "Dosya kaydedilemedi. Günlük veya depolama kotası dolmuş olabilir." });
      }
      io.to(room.id).emit("message", message);
      res.json({});
    },
  );
  const settings = async (name) => {
    const value = await db
      .prepare("SELECT * FROM account_settings WHERE name=?")
      .get(name);
    return {
      noise: value ? !!value.noise : true,
      quality: value?.quality || 720,
      shareAudio: !!value?.share_audio,
      server: value?.last_server || "community",
    };
  };
  const canManage = async (id, name) =>
    (await db
      .prepare("SELECT 1 FROM servers WHERE id=? AND owner=?")
      .get(id, name)) ||
    (id === "community" &&
      (await db.prepare("SELECT 1 FROM admins WHERE name=?").get(name)));
  const canModerate = async (id, name) =>
    (await canManage(id, name)) ||
    !!(await db
      .prepare("SELECT 1 FROM server_roles WHERE server=? AND name=?")
      .get(id, name));
  moderationTools = await moderation(io, db, users, { rooms, publish, publishServers, canManage, canModerate });
  const social = await friends(io, db, users, publishServers, moderationTools.banned, /^postgres(?:ql)?:\/\//.test(file));
  io.on("connection", (socket) => {
    let lastMessage = 0;
    const descriptions = new Map();
    on(socket, "serverRole", async (request, ack) => {
      const user = users.get(socket.id);
      if (!user || typeof ack !== "function") return;
      if (request?.server !== undefined && request.server !== user.server) return ack({ error: "Sunucu değişti. Menüyü yeniden aç." });
      if (
        user.server === "community" ||
        !(await canManage(user.server, user.name)) ||
        typeof request?.name !== "string" ||
        !["member", "moderator"].includes(request.role)
      )
        return ack({ error: "Rol değiştirme yetkin yok." });
      const name = (
        await db
          .prepare("SELECT name FROM accounts WHERE lower(name)=lower(?)")
          .get(request.name)
      )?.name;
      if (!name || name === user.name || !(await isMember(user.server, name)))
        return ack({ error: "Sunucunun başka bir üyesini seç." });
      if (request.role === "member")
        await db
          .prepare("DELETE FROM server_roles WHERE server=? AND name=?")
          .run(user.server, name);
      else
        await db
          .prepare(
            "INSERT INTO server_roles VALUES(?,?,'moderator') ON CONFLICT DO NOTHING",
          )
          .run(user.server, name);
      await publishServers(name);
      for (const target of users.values()) if (target.server === user.server && target.name === name) {
        const current = rooms.find(room => room.id === target.room), voice = rooms.find(room => room.id === target.voiceRoom);
        if (request.role === "member" && (current?.private || voice?.private)) {
          if (target.room) io.sockets.sockets.get(target.id)?.leave(target.room);
          Object.assign(target, { room: null, voice: false, voiceRoom: null, sharing: false });
          io.to(target.id).emit("closed"); io.to(target.id).emit("voiceClosed");
        }
      }
      publish(user.server);
      ack({});
    });
    on(socket, "register", async (_, ack) => {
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
        ...(await profile(name)),
      });
      socket.join("server:community");
      socket.join("account:" + name);
      typeof ack === "function" &&
        ack({
          id: socket.id,
          admin: !!(await db
            .prepare("SELECT 1 FROM admins WHERE name=?")
            .get(name)),
          state: { ...await snapshot("community"), servers: await serverList(name) },
          settings: await settings(name),
          social: await social.connected(socket),
        });
      publish("community");
    });
    on(socket, "selectServer", async (id, ack) => {
      const user = users.get(socket.id);
      if (!user || typeof ack !== "function") return;
      if (
        typeof id !== "string" ||
        !(await isMember(id, socket.data.name)) ||
        !(await db.prepare("SELECT 1 FROM servers WHERE id=?").get(id))
      )
        return ack({ error: "Sunucu bulunamadı." });
      const previous = user.server;
      if (user.room) socket.leave(user.room);
      socket.leave("server:" + previous);
      Object.assign(user, {
        server: id,
        room: null,
        voice: false,
        voiceRoom: null,
        sharing: false,
        muted: false,
      });
      socket.join("server:" + id);
      await db
        .prepare(
          `INSERT INTO account_settings(name,last_server) VALUES(?,?)
        ON CONFLICT(name) DO UPDATE SET last_server=excluded.last_server`,
        )
        .run(socket.data.name, id);
      ack({
        state: { ...await snapshot(id), servers: await serverList(socket.data.name) },
      });
      if (previous !== id) publish(previous);
      publish(id);
    });
    on(socket, "joinInvite", async (invite, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const target =
        typeof invite === "string" &&
        invite.length <= 128 &&
        (await db.prepare("SELECT id FROM servers WHERE invite=?").get(invite));
      if (!target || await moderationTools.banned(target.id, socket.data.name))
        return ack({
          error: "Davet bağlantısı geçersiz veya sunucu silinmiş.",
        });
      try {
        await db
          .prepare(
            "INSERT INTO server_members VALUES(?,?) ON CONFLICT DO NOTHING",
          )
          .run(target.id, socket.data.name);
      } catch {
        return ack({ error: "Sunucu üyeliği kaydedilemedi." });
      }
      await publishServers(socket.data.name);
      ack({ id: target.id });
    });
    on(socket, "leaveServer", async (id, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const name = socket.data.name;
      if (
        typeof id !== "string" ||
        id === "community" ||
        !(await isMember(id, name))
      )
        return ack({ error: "Bu sunucudan ayrılamazsın." });
      if (
        await db
          .prepare("SELECT 1 FROM servers WHERE id=? AND owner=?")
          .get(id, name)
      )
        return ack({
          error: "Sunucu sahibi ayrılamaz; sunucuyu silme seçeneğini kullan.",
        });
      try {
        await db.transaction(async () => {
          await db
            .prepare("DELETE FROM server_members WHERE server=? AND name=?")
            .run(id, name);
          await db
            .prepare(
              "DELETE FROM server_invitations WHERE server=? AND recipient=?",
            )
            .run(id, name);
          await db
            .prepare(
              "UPDATE account_settings SET last_server='community' WHERE name=? AND last_server=?",
            )
            .run(name, id);
        });
      } catch {
        return ack({ error: "Sunucudan ayrılma kaydedilemedi." });
      }
      for (const user of users.values())
        if (user.name === name && user.server === id) {
          const target = io.sockets.sockets.get(user.id);
          if (user.room) target?.leave(user.room);
          target?.leave("server:" + id);
          target?.join("server:community");
          Object.assign(user, {
            server: "community",
            room: null,
            voice: false,
            voiceRoom: null,
            sharing: false,
            muted: false,
          });
          target?.emit("serverClosed");
        }
      await publishServers(name);
      await social.publish(name);
      publish(id);
      publish("community");
      ack({});
    });
    on(socket, "settings", async (value, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      if (
        typeof value?.noise !== "boolean" ||
        typeof value.shareAudio !== "boolean" ||
        ![720, 1080].includes(value.quality)
      )
        return ack({ error: "Geçersiz ses veya yayın ayarı." });
      try {
        await db
          .prepare(
            `INSERT INTO account_settings(name,noise,quality,share_audio) VALUES(?,?,?,?)
          ON CONFLICT(name) DO UPDATE SET noise=excluded.noise,quality=excluded.quality,share_audio=excluded.share_audio`,
          )
          .run(
            socket.data.name,
            Number(value.noise),
            value.quality,
            Number(value.shareAudio),
          );
      } catch {
        return ack({ error: "Kişisel ayarlar kaydedilemedi." });
      }
      socket
        .to("account:" + socket.data.name)
        .emit("settings", await settings(socket.data.name));
      ack({});
    });
    on(socket, "manageServer", async (request, ack) => {
      if (typeof ack !== "function" || !users.has(socket.id)) return;
      const name = typeof request?.name === "string" ? request.name.trim() : "";
      if (request?.name !== undefined) {
        if (!name || name.length > 32)
          return ack({ error: "Sunucu adı 1–32 karakter olmalı." });
        const id = randomUUID();
        const defaults = [
          { id: randomUUID(), name: "genel", kind: "text", server: id },
          {
            id: randomUUID(),
            name: "Sohbet Salonu",
            kind: "voice",
            server: id,
          },
        ];
        try {
          await db.transaction(async () => {
            if (
              (
                await db
                  .prepare("SELECT count(*) n FROM servers WHERE owner=?")
                  .get(socket.data.name)
              ).n >= 100
            )
              throw Error("Sunucu sınırına ulaşıldı (100).");
            await db
              .prepare(
                "INSERT INTO servers(id,name,owner,invite) VALUES(?,?,?,?)",
              )
              .run(id, name, socket.data.name, randomUUID());
            await db
              .prepare("INSERT INTO server_members VALUES(?,?)")
              .run(id, socket.data.name);
            for (const r of defaults)
              await db
                .prepare(
                  "INSERT INTO rooms(id,name,kind,server) VALUES(?,?,?,?)",
                )
                .run(r.id, r.name, r.kind, id);
          });
        } catch {
          return ack({ error: "Sunucu oluşturulamadı." });
        }
        rooms.push(...defaults);
        await publishServers(socket.data.name);
        return ack({ id });
      }
      const id = request?.id;
      if (
        typeof id !== "string" ||
        id === "community" ||
        !(await canManage(id, socket.data.name))
      )
        return ack({ error: "Bu sunucuyu silme yetkin yok." });
      const members = await db
        .prepare(
          `SELECT name FROM server_members WHERE server=?
        UNION SELECT recipient AS name FROM server_invitations WHERE server=?`,
        )
        .all(id, id);
      try {
        if (
          !(await db.prepare("DELETE FROM servers WHERE id=?").run(id)).changes
        )
          return ack({ error: "Sunucu bulunamadı." });
      } catch {
        return ack({ error: "Sunucu silinemedi." });
      }
      for (let i = rooms.length - 1; i >= 0; i--)
        if (rooms[i].server === id) {
          rooms.splice(i, 1);
        }
      for (const u of users.values())
        if (u.server === id) {
          const client = io.sockets.sockets.get(u.id);
          if (u.room) client?.leave(u.room);
          client?.leave("server:" + id);
          client?.join("server:community");
          Object.assign(u, {
            room: null,
            server: "community",
            voice: false,
            voiceRoom: null,
            sharing: false,
            muted: false,
          });
          client?.emit("serverClosed");
        }
      for (const member of members) {
        await publishServers(member.name);
        await social.publish(member.name);
      }
      publish("community");
      ack({});
    });
    on(socket, "manage", async (request, ack) => {
      if (typeof ack !== "function") return;
      const serverId = users.get(socket.id)?.server;
      if (!serverId || !(await canModerate(serverId, socket.data.name)))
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
        await db
          .prepare("INSERT INTO rooms(id,name,kind,server) VALUES(?,?,?,?)")
          .run(id, name, request.kind, serverId);
        rooms.push({ id, name, kind: request.kind, server: serverId, category: "", private: 0 });
      } else if (
        rooms.some(
          (r) =>
            r.id === request?.id &&
            r.server === serverId &&
            !defaults.some((d) => d.id === r.id),
        )
      ) {
        const id = request.id;
        const target = rooms.find((r) => r.id === id);
        if (
          rooms.filter((r) => r.server === serverId && r.kind === target.kind)
            .length === 1
        )
          return ack("Sunucudaki son metin veya ses kanalı silinemez.");
        await db.prepare("DELETE FROM rooms WHERE id=?").run(id);
        rooms.splice(
          rooms.findIndex((r) => r.id === id),
          1,
        );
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
    on(socket, "join", async (room, ack) => {
      const user = users.get(socket.id);
      if (!user) return;
      const target = rooms.find(
        (r) => r.id === room && r.kind === "text" && r.server === user.server,
      );
      if (!target || (target.private && !await canModerate(user.server, user.name))) return typeof ack === "function" && ack(null);
      if (user.room) socket.leave(user.room);
      user.server = target.server;
      user.room = room;
      socket.join(room);
      if (typeof ack === "function") {
        const grouped = new Map();
        for (const reaction of await db
          .prepare(
            `SELECT r.message,r.emoji,count(*) AS count FROM reactions r
          JOIN messages m ON m.id=r.message WHERE m.room=? GROUP BY r.message,r.emoji`,
          )
          .all(room)) {
          if (!grouped.has(reaction.message)) grouped.set(reaction.message, []);
          grouped
            .get(reaction.message)
            .push({ emoji: reaction.emoji, count: reaction.count });
        }
        ack(
          (await db.prepare(`SELECT m.id,m.room,m.name,m.author,m.body,m.time,a.filename AS attachment FROM messages m LEFT JOIN attachments a ON a.message=m.id WHERE m.room=? ORDER BY m.time DESC,m.id DESC LIMIT 100`).all(room)).reverse().map((m) => ({ ...m, reactions: grouped.get(m.id) || [] })),
        );
      }
      publish(user.server);
    });
    on(socket, "message", async (body, ack) => {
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
        author: user.name,
        room: user.room,
        body: body.trim().slice(0, 2000),
        time: Date.now(),
      };
      await db.transaction(async () => {
        await lockAuthor(user.name);
        await db.prepare("INSERT INTO messages VALUES(?,?,?,?,?,?)").run(msg.id, user.room, msg.name, msg.author, msg.body, msg.time);
        await db.prepare("DELETE FROM messages WHERE room=? AND id NOT IN(SELECT id FROM messages WHERE room=? ORDER BY time DESC,id DESC LIMIT 100)").run(user.room, user.room);
      });
      io.to(user.room).emit("message", msg);
      typeof ack === "function" && ack({ ok: true });
    });
    on(socket, "reactMessage", async (request, ack) => {
      const user = users.get(socket.id);
      if (!user?.room || typeof ack !== "function") return;
      if (
        typeof request?.id !== "string" ||
        !["👍", "❤️", "😂", "🎉"].includes(request.emoji) ||
        !(await db
          .prepare("SELECT 1 FROM messages WHERE id=? AND room=?")
          .get(request.id, user.room))
      )
        return ack({ error: "Geçersiz mesaj tepkisi." });
      const removed = (
        await db
          .prepare(
            "DELETE FROM reactions WHERE message=? AND name=? AND emoji=?",
          )
          .run(request.id, user.name, request.emoji)
      ).changes;
      if (!removed)
        await db
          .prepare("INSERT INTO reactions VALUES(?,?,?)")
          .run(request.id, user.name, request.emoji);
      const reactions = await db
        .prepare(
          "SELECT emoji,count(*) AS count FROM reactions WHERE message=? GROUP BY emoji",
        )
        .all(request.id);
      io.to(user.room).emit("reactions", { id: request.id, reactions });
      ack({});
    });
    on(socket, "editMessage", async (request, ack) => {
      const user = users.get(socket.id);
      if (!user?.room || typeof ack !== "function") return;
      if (
        typeof request?.id !== "string" ||
        !(
          request.body === null ||
          (typeof request.body === "string" &&
            request.body.trim().length > 0 &&
            request.body.length <= 2000)
        )
      )
        return ack({ error: "Geçersiz mesaj işlemi." });
      const message = await db
        .prepare("SELECT * FROM messages WHERE id=? AND room=?")
        .get(request.id, user.room);
      if (
        !message ||
        (message.name !== user.name &&
          !(
            request.body === null && (await canModerate(user.server, user.name))
          ))
      )
        return ack({ error: "Bu mesajı değiştiremezsin." });
      if (request.body === null)
        await db.prepare("DELETE FROM messages WHERE id=?").run(message.id);
      else
        await db
          .prepare("UPDATE messages SET body=? WHERE id=?")
          .run(request.body.trim(), message.id);
      io.to(user.room).emit("messageChanged", {
        id: message.id,
        body: request.body === null ? null : request.body.trim(),
      });
      ack({});
    });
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
    on(socket, "signal", (payload) => {
      if (!payload || typeof payload.to !== "string" || payload.to.length > 64 || !validSignal(payload.data)) return;
      const a = users.get(socket.id),
        b = users.get(payload.to);
      if (!(a?.voice && b?.voice && !a.serverDeafened && !b.serverDeafened && a.server === b.server && a.voiceRoom === b.voiceRoom)) return;
      if (payload.data.description) {
        const now = Date.now();
        if (now - (descriptions.get(payload.to) || 0) < 500) return;
        if (descriptions.size >= 64) descriptions.delete(descriptions.keys().next().value);
        descriptions.set(payload.to, now);
      }
      io.to(b.id).emit("signal", { from: a.id, data: payload.data, serverMuted: !!a.serverMuted });
    });
    on(socket, "disconnect", () => {
      const id = users.get(socket.id)?.server;
      users.delete(socket.id);
      if (id) publish(id);
    });
  });
  app.use("/api", (error, _req, res, _next) => {
    res
      .status(error.status >= 400 && error.status < 500 ? error.status : 503)
      .json({ error: "İşlem tamamlanamadı; tekrar dene." });
  });
  return { server, io, closed };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!process.env.PUBLIC_URL?.startsWith("https://") && !process.env.CI)
    throw Error("Uzak HTTPS adresi gerekli");
  const { server, io, closed } = await createApp();
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => {
      io.close(() => closed.then(() => process.exit(0), () => process.exit(1)));
      setTimeout(() => process.exit(1), 10000).unref();
    });
  server.listen(
    Number(process.env.PORT) || 3000,
    process.env.PUBLIC_URL ? "0.0.0.0" : "127.0.0.1",
    () =>
      console.log(
        "Sesli hazır: http://localhost:" + (process.env.PORT || 3000),
      ),
  );
}
