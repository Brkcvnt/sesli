import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { cleanImage, reserveUpload } from "../uploads.js";
test("görsel yeniden kodlanır, EXIF ve eklenmiş içerik kaldırılır", async () => {
  const original = await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).jpeg().withMetadata({ exif: { IFD0: { Artist: "private-person" } } }).toBuffer();
  const bytes = await cleanImage(Buffer.concat([original, Buffer.from("PRIVATE-TRAILER")]), "image/jpeg");
  assert.equal((await sharp(bytes).metadata()).exif, undefined);
  assert.equal(bytes.includes(Buffer.from("PRIVATE-TRAILER")), false);
  await assert.rejects(cleanImage(Buffer.from("not an image"), "image/png"));
});
test("yükleme kotaları kullanıcı, sunucu, genel ve günlük sınırda reddeder", async () => {
  const mb = 1024*1024;
  for (const counts of [[200*mb,0,0], [0,25*mb,0], [0,0,50*mb], [0,0,0]]) {
    let i = 0, writes = 0;
    const db = { prepare: () => ({ get: async () => ({ bytes: counts[i++] }), run: async () => { writes++; return { changes: 0 }; } }) };
    await assert.rejects(reserveUpload(db, "test", "server", 1));
    assert.equal(writes, counts.every(n => n===0) ? 1 : 0);
  }
});
