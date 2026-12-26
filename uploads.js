// @ts-check
import { logError } from "./logger.js";
import express from "express";
import { randomUUID } from "node:crypto";
import { trustedOrigin } from "./accounts.js";
import sharp from "sharp";
sharp.concurrency(1);
sharp.cache({ memory: 16, files: 0, items: 16 });
let decoding = 0;
/** @param {Buffer} bytes @param {string} mime */
export async function cleanImage(bytes, mime) {
  if (decoding >= 2) throw Object.assign(Error("Görsel işleme meşgul."), { status: 503 });
  decoding++;
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning" }).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true });
    const result = await (mime === "image/png" ? image.png() : image.jpeg({ quality: 85 })).toBuffer();
    if (result.length > 2 * 1024 * 1024) throw Error("Görsel çok büyük.");
    return result;
  } catch (error) { logError("uploads.decode", error); throw error; } finally { decoding--; }
}
/** @param {import('./contracts.js').Database} db @param {string} name @param {string} server @param {number} size @param {number} [now] */
export async function reserveUpload(db, name, server, size, now = Date.now()) {
  const used = await db.prepare(`SELECT COALESCE(sum(length(a.content)),0) AS total,
    COALESCE(sum(CASE WHEN m.name=? THEN length(a.content) ELSE 0 END),0) AS owned,
    COALESCE(sum(CASE WHEN r.server=? THEN length(a.content) ELSE 0 END),0) AS server
    FROM attachments a JOIN messages m ON m.id=a.message JOIN rooms r ON r.id=m.room`).get(name, server);
  if (Number(used.total) + size > 200 * 1024 * 1024 || Number(used.owned) + size > 25 * 1024 * 1024 || Number(used.server) + size > 50 * 1024 * 1024) throw Error("upload quota");
  const day = Math.floor(now/86400000);
  if (!(await db.prepare("UPDATE accounts SET upload_day=?,upload_bytes=CASE WHEN upload_day=? THEN upload_bytes+? ELSE ? END WHERE name=? AND (CASE WHEN upload_day=? THEN upload_bytes ELSE 0 END)+?<=?").run(day, day, size, size, name, day, size, 10 * 1024 * 1024)).changes) throw Error("daily quota");
}

/** @param {import("express").Express} app @param {string} file @param {import("./contracts.js").ModuleContext} context */
export function registerUploads(app, file, context) {
  const { db, io, rooms, isMember, canModerate, lockAuthor } = context;
  app.get("/api/attachment/:id", async (req, res) => {
    const name = app.locals.identity(req);
    const file = await db
      .prepare(
        `SELECT a.*,r.server,r.private FROM attachments a JOIN messages m ON m.id=a.message JOIN rooms r ON r.id=m.room WHERE a.message=?`,
      )
      .get(req.params.id);
    if (!name || !file || !(await isMember(file.server, name)) || (file.private && !await canModerate(file.server, name)))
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
          decodeURIComponent(/** @type {string} */ (req.headers["x-file-name"] || "Dosya"))
            .split(/[\\/]/)
            .at(-1)?.replace(/[\x00-\x1f\x7f]/g, "")
            ?.slice(0, 160) || "Dosya";
      } catch (error) {
        logError("uploads.save", error);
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
          if (error && typeof error === "object" && "status" in error && error.status === 503) return res.set("Retry-After", "1").status(503).json({ error: "Görsel işleme meşgul. Biraz sonra tekrar dene." });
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
      } catch (error) {
        logError("uploads.save", error);
        return res.status(429).json({ error: "Dosya kaydedilemedi. Günlük veya depolama kotası dolmuş olabilir." });
      }
      io.to(room.id).emit("message", message);
      res.json({});
    },
  );
}
