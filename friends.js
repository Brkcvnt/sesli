import { logError } from "./logger.js";
import { randomUUID } from "node:crypto";
import { on } from "./limits.js";

export async function friends(io, db, users, publishServers, banned, remote = false) {
  const lockPair = (a, b) => db.prepare("SELECT name FROM accounts WHERE name IN(?,?) ORDER BY name" + (remote ? " FOR UPDATE" : "")).all(a, b);
  await db.exec(`CREATE TABLE IF NOT EXISTS friendships(
    sender TEXT REFERENCES accounts(name) ON DELETE CASCADE,
    recipient TEXT REFERENCES accounts(name) ON DELETE CASCADE,
    accepted BIGINT NOT NULL DEFAULT 0, PRIMARY KEY(sender,recipient), CHECK(sender<>recipient));
    CREATE TABLE IF NOT EXISTS server_invitations(
    id TEXT PRIMARY KEY, server TEXT REFERENCES servers(id) ON DELETE CASCADE,
    sender TEXT REFERENCES accounts(name) ON DELETE CASCADE,
    recipient TEXT REFERENCES accounts(name) ON DELETE CASCADE, UNIQUE(server,recipient));
    CREATE INDEX IF NOT EXISTS friendship_recipient ON friendships(recipient);
    CREATE UNIQUE INDEX IF NOT EXISTS friendship_pair ON friendships((CASE WHEN sender<recipient THEN sender ELSE recipient END),(CASE WHEN sender<recipient THEN recipient ELSE sender END));
    CREATE INDEX IF NOT EXISTS invitation_recipient ON server_invitations(recipient);
    CREATE INDEX IF NOT EXISTS invitation_sender ON server_invitations(sender);
    CREATE TABLE IF NOT EXISTS blocks(
      blocker TEXT REFERENCES accounts(name) ON DELETE CASCADE,
      blocked TEXT REFERENCES accounts(name) ON DELETE CASCADE,
      PRIMARY KEY(blocker,blocked), CHECK(blocker<>blocked));
    CREATE TABLE IF NOT EXISTS direct_messages(
      id TEXT PRIMARY KEY, sender TEXT REFERENCES accounts(name) ON DELETE CASCADE,
      recipient TEXT REFERENCES accounts(name) ON DELETE CASCADE, body TEXT NOT NULL, time BIGINT NOT NULL);
    CREATE INDEX IF NOT EXISTS dm_pair_time ON direct_messages(sender,recipient,time);`);
  async function read(name) {
    const rows = await db
      .prepare("SELECT * FROM friendships WHERE sender=? OR recipient=?")
      .all(name, name);
    return {
      friends: rows
        .filter((r) => r.accepted)
        .map((r) => {
          const friend = r.sender === name ? r.recipient : r.sender;
          return {
            name: friend,
            online: !!io.sockets.adapter.rooms.get("account:" + friend)?.size,
          };
        }),
      incoming: rows
        .filter((r) => !r.accepted && r.recipient === name)
        .map((r) => ({ name: r.sender })),
      outgoing: rows
        .filter((r) => !r.accepted && r.sender === name)
        .map((r) => ({ name: r.recipient })),
      blocked: await db
        .prepare("SELECT blocked AS name FROM blocks WHERE blocker=?")
        .all(name),
      invitations: await db
        .prepare(
          `SELECT i.id,i.server,i.sender,s.name FROM server_invitations i
        JOIN servers s ON s.id=i.server WHERE i.recipient=?`,
        )
        .all(name),
    };
  }
  async function contacts(name) {
    const rows = await db
      .prepare(
        `SELECT sender,recipient FROM friendships WHERE sender=? OR recipient=?
      UNION SELECT sender,recipient FROM server_invitations WHERE sender=? OR recipient=?`,
      )
      .all(name, name, name, name);
    return [
      ...new Set(
        rows.flatMap((r) => [r.sender, r.recipient]).filter((n) => n !== name),
      ),
    ];
  }
  async function publish(name) {
    const related = await contacts(name);
    for (const id of io.sockets.adapter.rooms.get("account:" + name) || []) {
      const socket = io.sockets.sockets.get(id);
      if (socket) socket.data.socialContacts = related;
    }
    io.to("account:" + name).emit("social", await read(name));
  }
  io.on("connection", (socket) => {
    on(socket, "directMessage", async (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const self = socket.data.name;
      const other =
        typeof request?.name === "string" &&
        request.name.length <= 24 &&
        (
          await db
            .prepare("SELECT name FROM accounts WHERE lower(name)=lower(?)")
            .get(request.name)
        )?.name;
      if (
        !other ||
        !(await db
          .prepare(
            "SELECT 1 FROM friendships WHERE accepted=1 AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))",
          )
          .get(self, other, other, self)) ||
        (await db
          .prepare(
            "SELECT 1 FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)",
          )
          .get(self, other, other, self))
      )
        return ack({ error: "Bu kişiye mesaj gönderemezsin." });
      if (request.body === undefined)
        return ack({
          messages: await (
            await db
              .prepare(
                `SELECT * FROM direct_messages WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY time DESC,id DESC LIMIT 100`,
              )
              .all(self, other, other, self)
          ).reverse(),
        });
      if (
        typeof request.body !== "string" ||
        !request.body.trim() ||
        request.body.length > 2000
      )
        return ack({ error: "Mesaj 1–2000 karakter olmalı." });
      const message = {
        id: randomUUID(),
        sender: self,
        recipient: other,
        body: request.body.trim(),
        time: Date.now(),
      };
      await db
        .prepare("INSERT INTO direct_messages VALUES(?,?,?,?,?)")
        .run(message.id, self, other, message.body, message.time);
      await db
        .prepare(
          `DELETE FROM direct_messages WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) AND id NOT IN
        (SELECT id FROM direct_messages WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY time DESC,id DESC LIMIT 100)`,
        )
        .run(self, other, other, self, self, other, other, self);
      io.to("account:" + self)
        .to("account:" + other)
        .emit("directMessage", message);
      ack({});
    });
    on(socket, "friend", async (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const self = socket.data.name;
      const requested =
        typeof request?.name === "string" ? request.name.trim() : "";
      const name =
        requested.length <= 24 &&
        (
          await db
            .prepare("SELECT name FROM accounts WHERE lower(name)=lower(?)")
            .get(requested)
        )?.name;
      if (!name)
        return ack(
          request?.action === "request"
            ? {}
            : { error: "İşlem tamamlanamadı." },
        );
      if (!name || name.length > 24 || name === self)
        return ack({ error: "Geçerli bir arkadaş kullanıcı adı gir." });
      try {
        if (request.action === "request") {
          if (
            await db
              .prepare(
                "SELECT 1 FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)",
              )
              .get(self, name, name, self)
          )
            return ack({});
          if (
            await db
              .prepare(
                "SELECT 1 FROM friendships WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)",
              )
              .get(self, name, name, self)
          )
            return ack({
              error: "Zaten arkadaşsınız veya bekleyen bir istek var.",
            });
          await db
            .prepare("INSERT INTO friendships(sender,recipient) VALUES(?,?)")
            .run(self, name);
        } else if (request.action === "accept") {
          if (
            !(
              await db
                .prepare(
                  "UPDATE friendships SET accepted=1 WHERE sender=? AND recipient=? AND accepted=0",
                )
                .run(name, self)
            ).changes
          )
            return ack({ error: "Arkadaşlık isteği bulunamadı." });
        } else if (request.action === "block") {
          await db.transaction(async () => {
            await lockPair(self, name);
            await db
              .prepare("INSERT INTO blocks VALUES(?,?) ON CONFLICT DO NOTHING")
              .run(self, name);
            await db
              .prepare(
                "DELETE FROM friendships WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)",
              )
              .run(self, name, name, self);
            await db
              .prepare(
                "DELETE FROM server_invitations WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)",
              )
              .run(self, name, name, self);
          });
        } else if (request.action === "unblock") {
          await db
            .prepare("DELETE FROM blocks WHERE blocker=? AND blocked=?")
            .run(self, name);
        } else if (request.action === "remove") {
          await db
            .prepare(
              "DELETE FROM friendships WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)",
            )
            .run(self, name, name, self);
        } else return ack({ error: "Geçersiz arkadaşlık işlemi." });
      } catch (error) {
        logError("socket.friend", error);
        return ack({ error: "Arkadaşlık işlemi kaydedilemedi." });
      }
      await publish(self);
      await publish(name);
      ack({});
    });
    on(socket, "inviteFriend", async (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const self = socket.data.name;
      if (
        typeof request?.name !== "string" ||
        typeof request.server !== "string"
      )
        return ack({ error: "Geçersiz davet." });
      if (request.name.length > 24 || request.server.length > 64) return ack({ error: "Geçersiz davet." });
      const target = await db.prepare("SELECT name FROM accounts WHERE lower(name)=lower(?)").get(request.name.trim());
      if (!target) return ack({ error: "Davet gönderilemiyor." });
      request = { ...request, name: target.name };
      if (await banned(request.server, request.name) || await db.prepare("SELECT 1 FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)").get(self, request.name, request.name, self))
        return ack({ error: "Davet gönderilemiyor." });
      const member = await db
        .prepare("SELECT 1 FROM server_members WHERE server=? AND name=?")
        .get(request.server, self);
      const friendship = await db
        .prepare(
          "SELECT 1 FROM friendships WHERE accepted=1 AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))",
        )
        .get(self, request.name, request.name, self);
      if (!member || !friendship)
        return ack({
          error:
            "Yalnızca arkadaşını, üyesi olduğun sunucuya davet edebilirsin.",
        });
      if (
        await db
          .prepare("SELECT 1 FROM server_members WHERE server=? AND name=?")
          .get(request.server, request.name)
      )
        return ack({ error: "Arkadaşın zaten bu sunucuda." });
      try {
        const result = await db.transaction(async () => {
          await lockPair(self, request.name);
          if (await banned(request.server, request.name) || await db.prepare("SELECT 1 FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)").get(self, request.name, request.name, self)) return { error: "Davet gönderilemiyor." };
          if (!await db.prepare("SELECT 1 FROM server_members WHERE server=? AND name=?").get(request.server, self) || !await db.prepare("SELECT 1 FROM friendships WHERE accepted=1 AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))").get(self, request.name, request.name, self)) return { error: "Davet gönderilemiyor." };
          await db
          .prepare(
            "INSERT INTO server_invitations VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
          )
          .run(randomUUID(), request.server, self, request.name);
          return {};
        });
        if (result.error) return ack(result);
      } catch (error) {
        logError("socket.inviteFriend", error);
        return ack({ error: "Davet kaydedilemedi." });
      }
      await publish(self);
      await publish(request.name);
      ack({});
    });
    on(socket, "answerInvite", async (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      if (
        typeof request?.id !== "string" ||
        typeof request.accept !== "boolean"
      )
        return ack({ error: "Geçersiz davet yanıtı." });
      const self = socket.data.name;
      const invite = await db
        .prepare("SELECT * FROM server_invitations WHERE id=? AND recipient=?")
        .get(request.id, self);
      if (!invite)
        return ack({ error: "Davet bulunamadı veya sunucu silinmiş." });
      if (request.accept && (await banned(invite.server, self) || await db.prepare("SELECT 1 FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)").get(self, invite.sender, invite.sender, self))) return ack({ error: "Davet kabul edilemiyor." });
      try {
        await db.transaction(async () => {
          await lockPair(self, invite.sender);
          if (!await db.prepare("SELECT 1 FROM server_invitations WHERE id=? AND recipient=?").get(invite.id, self)) throw Error("Davet artık geçerli değil.");
          if (request.accept && (await banned(invite.server, self) || await db.prepare("SELECT 1 FROM blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)").get(self, invite.sender, invite.sender, self))) throw Error("Davet kabul edilemiyor.");
          if (request.accept)
            await db
              .prepare(
                "INSERT INTO server_members VALUES(?,?) ON CONFLICT DO NOTHING",
              )
              .run(invite.server, self);
          await db
            .prepare("DELETE FROM server_invitations WHERE id=?")
            .run(invite.id);
        });
      } catch (error) {
        logError("socket.answerInvite", error);
        return ack({ error: "Davet yanıtı kaydedilemedi." });
      }
      await publishServers(self);
      await publish(self);
      await publish(invite.sender);
      ack(request.accept ? { id: invite.server } : {});
    });
    on(socket, "disconnect", async () => {
      if (socket.data.accountDeleted) {
        for (const name of socket.data.socialContacts || []) await publish(name);
      } else presence(socket);
    });
  });
  return {
    publish,
    async connected(socket) {
      socket.data.socialContacts = await contacts(socket.data.name);
      presence(socket);
      return await read(socket.data.name);
    },
  };
  function presence(socket) {
    const targets = (socket.data.socialContacts || []).map(name => "account:" + name);
    if (targets.length) io.to(targets).emit("friendPresence", { name: socket.data.name, online: !!io.sockets.adapter.rooms.get("account:" + socket.data.name)?.size });
  }
}
