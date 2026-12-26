// @ts-check
import { on } from "./limits.js";
import { randomUUID } from "node:crypto";

/** Only a notice reaches other channels; message bodies remain in the joined room.
 * @param {import('./contracts.js').ModuleContext} context
 * @param {import('./contracts.js').Message} msg
 */
export async function notifyMessage({ io, users, rooms, canModerate }, msg) {
  const target = rooms.find(room => room.id === msg.room);
  if (!target) return;
  const names = new Set([...users.values()].filter(other => other.server === target.server).map(other => other.name));
  for (const name of names) {
    if (name === msg.name || target.private && !await canModerate(target.server, name)) continue;
    const mention = new RegExp("(?:^|[^\\p{L}\\p{N}_])@" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}_])", "iu").test(msg.body);
    io.to("account:" + name).emit("messageNotice", { id: msg.id, room: msg.room, server: target.server, name: msg.name, mention });
  }
}

/** @param {import("./contracts.js").ModuleContext} context */
export function messages(context) {
  const { io, db, users, rooms, canModerate, lockAuthor, publish } = context;
  io.on("connection", socket => {
    let lastMessage = 0;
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
          (await db.prepare(`SELECT m.id,m.room,m.name,m.author,m.body,m.time,m.reply_to,p.name AS reply_name,p.body AS reply_body,a.filename AS attachment FROM messages m LEFT JOIN attachments a ON a.message=m.id LEFT JOIN messages p ON p.id=m.reply_to AND p.room=m.room WHERE m.room=? ORDER BY m.time DESC,m.id DESC LIMIT 100`).all(room)).reverse().map((m) => ({ ...m, reactions: grouped.get(m.id) || [] })),
        );
      }
      publish(user.server);
    });
    on(socket, "message", async (request, ack) => {
      const body = typeof request === "string" ? request : request?.body;
      const replyTo = typeof request === "object" ? request?.replyTo ?? null : null;
      const user = users.get(socket.id);
      if (!user?.room || typeof body !== "string" || !body.trim()) return;
      if (Date.now() - lastMessage < 500)
        return (
          typeof ack === "function" &&
          ack({ error: "Biraz yavaşla; tekrar gönderebilirsin." })
        );
      if (replyTo !== null && (typeof replyTo !== "string" || replyTo.length > 64)) return typeof ack === "function" && ack({ error: "Geçersiz mesaj işlemi." });
      const reply = replyTo ? await db.prepare("SELECT id,name,body FROM messages WHERE id=? AND room=?").get(replyTo, user.room) : null;
      if (replyTo && !reply) return typeof ack === "function" && ack({ error: "Yanıtlanan mesaj bulunamadı." });
      lastMessage = Date.now();
      /** @type {import('./contracts.js').Message} */
      const msg = {
        id: randomUUID(),
        name: user.name,
        author: user.name,
        room: user.room,
        body: body.trim().slice(0, 2000),
        time: Date.now(),
        reply_to: reply?.id || null, reply_name: reply?.name || null, reply_body: reply?.body || null,
      };
      await db.transaction(async () => {
        await lockAuthor(user.name);
        await db.prepare("INSERT INTO messages(id,room,name,author,body,time,reply_to) VALUES(?,?,?,?,?,?,?)").run(msg.id, user.room, msg.name, msg.author, msg.body, msg.time, msg.reply_to);
        await db.prepare("DELETE FROM messages WHERE room=? AND id NOT IN(SELECT id FROM messages WHERE room=? ORDER BY time DESC,id DESC LIMIT 100)").run(user.room, user.room);
      });
      io.to(user.room).emit("message", msg);
      await notifyMessage(context, msg);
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
  });
}
