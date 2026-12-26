import sharp from "sharp";
sharp.concurrency(1);
sharp.cache({ memory: 16, files: 0, items: 16 });
let decoding = 0;
export async function cleanImage(bytes, mime) {
  if (decoding >= 2) throw Object.assign(Error("Görsel işleme meşgul."), { status: 503 });
  decoding++;
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning" }).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true });
    const result = await (mime === "image/png" ? image.png() : image.jpeg({ quality: 85 })).toBuffer();
    if (result.length > 2 * 1024 * 1024) throw Error("Görsel çok büyük.");
    return result;
  } finally { decoding--; }
}
export async function reserveUpload(db, name, server, size, now = Date.now()) {
  const total = await db.prepare("SELECT COALESCE(sum(length(content)),0) AS bytes FROM attachments").get();
  const owned = await db.prepare("SELECT COALESCE(sum(length(a.content)),0) AS bytes FROM attachments a JOIN messages m ON m.id=a.message WHERE m.name=?").get(name);
  const serverBytes = await db.prepare("SELECT COALESCE(sum(length(a.content)),0) AS bytes FROM attachments a JOIN messages m ON m.id=a.message JOIN rooms r ON r.id=m.room WHERE r.server=?").get(server);
  if (Number(total.bytes) + size > 200 * 1024 * 1024 || Number(owned.bytes) + size > 25 * 1024 * 1024 || Number(serverBytes.bytes) + size > 50 * 1024 * 1024) throw Error("upload quota");
  const day = Math.floor(now/86400000);
  if (!(await db.prepare("UPDATE accounts SET upload_day=?,upload_bytes=CASE WHEN upload_day=? THEN upload_bytes+? ELSE ? END WHERE name=? AND (CASE WHEN upload_day=? THEN upload_bytes ELSE 0 END)+?<=?").run(day, day, size, size, name, day, size, 10 * 1024 * 1024)).changes) throw Error("daily quota");
}
