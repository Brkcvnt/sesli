import { randomUUID } from "node:crypto";

export function friends(io, db, users, publishServers) {
  db.exec(`CREATE TABLE IF NOT EXISTS friendships(
    sender TEXT REFERENCES accounts(name) ON DELETE CASCADE,
    recipient TEXT REFERENCES accounts(name) ON DELETE CASCADE,
    accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sender,recipient), CHECK(sender<>recipient));
    CREATE TABLE IF NOT EXISTS server_invitations(
    id TEXT PRIMARY KEY, server TEXT REFERENCES servers(id) ON DELETE CASCADE,
    sender TEXT REFERENCES accounts(name) ON DELETE CASCADE,
    recipient TEXT REFERENCES accounts(name) ON DELETE CASCADE, UNIQUE(server,recipient));`);
  function read(name) {
    const rows = db.prepare("SELECT * FROM friendships WHERE sender=? OR recipient=?").all(name, name);
    const online = new Set([...users.values()].filter((u) => io.sockets.sockets.get(u.id)?.connected).map((u) => u.name));
    return {
      friends: rows.filter((r) => r.accepted).map((r) => {
        const friend = r.sender === name ? r.recipient : r.sender;
        return { name: friend, online: online.has(friend) };
      }),
      incoming: rows.filter((r) => !r.accepted && r.recipient === name).map((r) => ({ name: r.sender })),
      outgoing: rows.filter((r) => !r.accepted && r.sender === name).map((r) => ({ name: r.recipient })),
      invitations: db.prepare(`SELECT i.id,i.server,i.sender,s.name FROM server_invitations i
        JOIN servers s ON s.id=i.server WHERE i.recipient=?`).all(name),
    };
  }
  function contacts(name) {
    const rows = db.prepare(`SELECT sender,recipient FROM friendships WHERE sender=? OR recipient=?
      UNION SELECT sender,recipient FROM server_invitations WHERE sender=? OR recipient=?`).all(name, name, name, name);
    return [...new Set(rows.flatMap((r) => [r.sender, r.recipient]).filter((n) => n !== name))];
  }
  function publish(name) {
    const related = contacts(name);
    for (const socket of io.sockets.sockets.values())
      if (socket.data.name === name) socket.data.socialContacts = related;
    io.to("account:" + name).emit("social", read(name));
  }
  io.on("connection", (socket) => {
    socket.on("friend", (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const self = socket.data.name;
      const name = typeof request?.name === "string" ? request.name.trim() : "";
      if (!name || name.length > 24 || name === self) return ack({ error: "Geçerli bir arkadaş kullanıcı adı gir." });
      try {
        if (request.action === "request") {
          if (!db.prepare("SELECT 1 FROM accounts WHERE name=?").get(name)) return ack({ error: "Kullanıcı bulunamadı." });
          if (db.prepare("SELECT 1 FROM friendships WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)").get(self, name, name, self))
            return ack({ error: "Zaten arkadaşsınız veya bekleyen bir istek var." });
          db.prepare("INSERT INTO friendships(sender,recipient) VALUES(?,?)").run(self, name);
        } else if (request.action === "accept") {
          if (!db.prepare("UPDATE friendships SET accepted=1 WHERE sender=? AND recipient=? AND accepted=0").run(name, self).changes)
            return ack({ error: "Arkadaşlık isteği bulunamadı." });
        } else if (request.action === "remove") {
          db.prepare("DELETE FROM friendships WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)").run(self, name, name, self);
        } else return ack({ error: "Geçersiz arkadaşlık işlemi." });
      } catch { return ack({ error: "Arkadaşlık işlemi kaydedilemedi." }); }
      publish(self);
      publish(name);
      ack({});
    });
    socket.on("inviteFriend", (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      const self = socket.data.name;
      if (typeof request?.name !== "string" || typeof request.server !== "string") return ack({ error: "Geçersiz davet." });
      const member = db.prepare("SELECT 1 FROM server_members WHERE server=? AND name=?").get(request.server, self);
      const friendship = db.prepare("SELECT 1 FROM friendships WHERE accepted=1 AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))")
        .get(self, request.name, request.name, self);
      if (!member || !friendship) return ack({ error: "Yalnızca arkadaşını, üyesi olduğun sunucuya davet edebilirsin." });
      if (db.prepare("SELECT 1 FROM server_members WHERE server=? AND name=?").get(request.server, request.name))
        return ack({ error: "Arkadaşın zaten bu sunucuda." });
      try {
        db.prepare("INSERT OR IGNORE INTO server_invitations VALUES(?,?,?,?)").run(randomUUID(), request.server, self, request.name);
      } catch { return ack({ error: "Davet kaydedilemedi." }); }
      publish(self);
      publish(request.name);
      ack({});
    });
    socket.on("answerInvite", (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      if (typeof request?.id !== "string" || typeof request.accept !== "boolean") return ack({ error: "Geçersiz davet yanıtı." });
      const self = socket.data.name;
      const invite = db.prepare("SELECT * FROM server_invitations WHERE id=? AND recipient=?").get(request.id, self);
      if (!invite) return ack({ error: "Davet bulunamadı veya sunucu silinmiş." });
      db.exec("BEGIN");
      try {
        if (request.accept) db.prepare("INSERT OR IGNORE INTO server_members VALUES(?,?)").run(invite.server, self);
        db.prepare("DELETE FROM server_invitations WHERE id=?").run(invite.id);
        db.exec("COMMIT");
      } catch {
        db.exec("ROLLBACK");
        return ack({ error: "Davet yanıtı kaydedilemedi." });
      }
      publishServers(self);
      publish(self);
      publish(invite.sender);
      ack(request.accept ? { id: invite.server } : {});
    });
    socket.on("disconnect", () => {
      for (const name of socket.data.socialContacts || []) publish(name);
    });
  });
  return {
    publish,
    connected(socket) {
      socket.data.socialContacts = contacts(socket.data.name);
      for (const name of socket.data.socialContacts) publish(name);
      return read(socket.data.name);
    },
  };
}
