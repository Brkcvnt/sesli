// @ts-check
import { logError } from "./logger.js";
import { on } from "./limits.js";
import { randomUUID } from "node:crypto";

/** @param {import("./contracts.js").ModuleContext} context */
export function servers(context) {
  const { io, db, users, rooms, defaults, canManage, canModerate, isMember, publishServers, snapshot, serverList, publish, social, moderationTools, changeRooms, profile, settings } = context;
  io.on("connection", socket => {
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
      } catch (error) {
        logError("socket.joinInvite", error);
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
      } catch (error) {
        logError("socket.leaveServer", error);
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
          await changeRooms(async () => {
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
        } catch (error) {
          logError("socket.manageServer", error);
          return ack({ error: "Sunucu oluşturulamadı." });
        }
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
          !(await changeRooms(() => db.prepare("DELETE FROM servers WHERE id=?").run(id))).changes
        )
          return ack({ error: "Sunucu bulunamadı." });
      } catch (error) {
        logError("socket.manageServer", error);
        return ack({ error: "Sunucu silinemedi." });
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
        await changeRooms(async () => {
          if (rooms.filter(room => room.server === serverId).length >= 50) throw Error("Kanal sınırı.");
          return db.prepare("INSERT INTO rooms(id,name,kind,server) VALUES(?,?,?,?)").run(id, name, request.kind, serverId);
        });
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
        if (!target) return ack("Geçerli bir oda adı seç veya özel bir odayı sil.");
        if (
          rooms.filter((r) => r.server === serverId && r.kind === target.kind)
            .length === 1
        )
          return ack("Sunucudaki son metin veya ses kanalı silinemez.");
        await changeRooms(async () => {
          if (rooms.filter(room => room.server === serverId && room.kind === target.kind).length <= 1) throw Error("Son kanal.");
          return db.prepare("DELETE FROM rooms WHERE id=?").run(id);
        });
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
  });
}
