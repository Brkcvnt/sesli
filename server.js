import { accounts } from "./accounts.js";
process.env.PUBLIC_URL ||= process.env.RENDER_EXTERNAL_URL || "";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

export function createApp(file = process.env.DB_FILE || "data/sesli.db") {
  const app = express();
  if (process.env.RENDER) app.set("trust proxy", 1);
  const server = createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 24000 });
  const db = accounts(app, io, file);

  if (
    !db
      .prepare("PRAGMA table_info(rooms)")
      .all()
      .some((c) => c.name === "kind")
  )
    db.exec("ALTER TABLE rooms ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'");
  const rooms = [
    { id: "lounge", name: "genel", kind: "text" },
    { id: "gaming", name: "oyun", kind: "text" },
    { id: "focus", name: "çalışma", kind: "text" },
    { id: "salon", name: "Sohbet Salonu", kind: "voice" },
    { id: "game", name: "Oyun Odası", kind: "voice" },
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
  app.use("/downloads", (req,res,next)=>{
    res.set("Content-Disposition",'attachment; filename="Sesli.apk"');
    res.type("application/vnd.android.package-archive");
    next();
  });
  app.use(express.static(fileURLToPath(new URL("./public", import.meta.url))));
  const publish = () => io.emit("state", { rooms, users: [...users.values()] });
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
        voice: false,
        muted: false,
      });
      typeof ack === "function" &&
        ack({
          id: socket.id,
          admin: !!db.prepare("SELECT 1 FROM admins WHERE name=?").get(name),
        });
      publish();
    });
    socket.on("manage", (request, ack) => {
      if (typeof ack !== "function") return;
      if (
        !db.prepare("SELECT 1 FROM admins WHERE name=?").get(socket.data.name)
      )
        return ack("Yönetici yetkisi gerekli.");
      const name =
        typeof request?.name === "string" ? request.name.trim() : null;
      if (
        typeof name === "string" &&
        name.length &&
        name.length <= 32 &&
        ["text", "voice"].includes(request.kind) &&
        rooms.length < 50 &&
        !rooms.some((r) => r.name === name)
      ) {
        const id = randomUUID();
        db.prepare("INSERT INTO rooms(id,name,kind) VALUES(?,?,?)").run(
          id,
          name,
          request.kind,
        );
        rooms.push({ id, name, kind: request.kind });
        if (request.kind === "text") history.set(id, []);
      } else if (rooms.slice(5).some((r) => r.id === request?.id)) {
        const id = request.id;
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
      publish();
      ack(null);
    });
    socket.on("join", (room, ack) => {
      const user = users.get(socket.id);
      if (!user || !history.has(room)) return;
      if (user.room) socket.leave(user.room);
      user.room = room;
      socket.join(room);
      typeof ack === "function" && ack(history.get(room));
      publish();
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
        !rooms.some((r) => r.kind === "voice" && r.id === enabled)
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
      publish();
    });
    socket.on("sharing", (value) => {
      const user = users.get(socket.id);
      if (user?.voice) {
        user.sharing = value === true;
        publish();
      }
    });
    socket.on("muted", (value) => {
      const user = users.get(socket.id);
      if (user?.voice) {
        user.muted = value === true;
        publish();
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
      users.delete(socket.id);
      publish();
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
