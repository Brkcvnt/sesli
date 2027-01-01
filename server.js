import { logError } from "./logger.js";
import { accounts, trustedOrigin } from "./accounts.js";
import { friends } from "./friends.js";
import { profiles, settingsEvents } from "./profiles.js";
import { moderation } from "./moderation.js";
import { iceProvider } from "./turn.js";
import { releaseProvider } from "./updates.js";
import { on } from "./limits.js";
import { servers } from "./servers.js";
import { messages } from "./messages.js";
import { voice } from "./voice.js";
import { roomChanges } from "./rooms.js";
import { administration } from "./administration.js";
process.env.PUBLIC_URL ||= process.env.RENDER_EXTERNAL_URL || "";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import compression from "compression";
import { registerUploads } from "./uploads.js";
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
  closed.catch(error => logError("server.close", error));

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
  const changeRooms = roomChanges(db, rooms);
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

  if (!(await db.columns("messages")).includes("reply_to")) await db.exec("ALTER TABLE messages ADD COLUMN reply_to TEXT DEFAULT NULL REFERENCES messages(id) ON DELETE SET NULL");

  const users = new Map();
  await db.exec(`CREATE TABLE IF NOT EXISTS server_roles(
    server TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role='moderator'),
    PRIMARY KEY(server,name), FOREIGN KEY(server,name) REFERENCES server_members(server,name) ON DELETE CASCADE);`);
  const profile = await profiles(io, db, users);
  const getIceServers = iceProvider();
  app.get("/api/updates", async (_req, res) => {
    res.set("Cache-Control", "public, max-age=60");
    try { res.json(await latestRelease()); }
    catch (error) { logError("server.updates", error); res.status(503).json({ error: "Güncelleme bilgisi alınamadı. Biraz sonra tekrar dene." }); }
  });
  app.get("/api/config", async (req, res) => {
    const name = app.locals.identity(req);
    res.set("Cache-Control", "private, no-store");
    if (!name) return res.status(401).json({ error: "Giriş gerekli." });
    try {
      res.json({ iceServers: await getIceServers(name), version });
    } catch (error) {
      logError("server.config", error);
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
    } catch (error) { logError("server.health", error); res.status(503).json({ ok: false }); }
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
      try { io.to("server:" + id).emit("state", await snapshot(id)); } catch (error) { logError("server.state", error);  }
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
  moderationTools = await moderation(io, db, users, { rooms, changeRooms, publish, publishServers, canManage, canModerate });
  const social = await friends(io, db, users, publishServers, moderationTools.banned, /^postgres(?:ql)?:\/\//.test(file));
  const context = { io, db, users, rooms, defaults, canManage, canModerate, isMember, publishServers, snapshot, serverList, publish, social, moderationTools, changeRooms, lockAuthor, profile, settings };
  await administration(app, file, context);
  registerUploads(app, file, context);
  settingsEvents(context);
  servers(context);
  messages(context);
  voice(context);
  io.on("connection", (socket) => {
    on(socket, "disconnect", () => {
      const id = users.get(socket.id)?.server;
      users.delete(socket.id);
      if (id) publish(id);
    });
  });
  app.use("/api", (error, _req, res, _next) => {
    logError("server.request", error);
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
