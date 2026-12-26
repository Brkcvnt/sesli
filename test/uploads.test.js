import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { mkdtempSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { openDatabase } from "../storage.js";
import { createApp } from "../server.js";
import { cleanImage, reserveUpload } from "../uploads.js";
test("görsel yeniden kodlanır, EXIF ve eklenmiş içerik kaldırılır", async () => {
  const original = await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).jpeg().withMetadata({ exif: { IFD0: { Artist: "private-person" } } }).toBuffer();
  const bytes = await cleanImage(Buffer.concat([original, Buffer.from("PRIVATE-TRAILER")]), "image/jpeg");
  assert.equal((await sharp(bytes).metadata()).exif, undefined);
  assert.equal(bytes.includes(Buffer.from("PRIVATE-TRAILER")), false);
  await assert.rejects(cleanImage(Buffer.from("not an image"), "image/png"));
  const pending = [cleanImage(original, "image/jpeg"), cleanImage(original, "image/jpeg")];
  await assert.rejects(cleanImage(original, "image/jpeg"), { status: 503 });
  await Promise.all(pending);
  await cleanImage(original, "image/jpeg");
});
test("yükleme kotaları kullanıcı, sunucu, genel ve günlük sınırda reddeder", async () => {
  const mb = 1024*1024;
  for (const counts of [[200*mb,0,0], [0,25*mb,0], [0,0,50*mb], [0,0,0]]) {
    let writes = 0;
    const db = { prepare: () => ({ get: async () => ({ total: counts[0], owned: counts[1], server: counts[2] }), run: async () => { writes++; return { changes: 0 }; } }) };
    await assert.rejects(reserveUpload(db, "test", "server", 1));
    assert.equal(writes, counts.every(n => n===0) ? 1 : 0);
  }
});

test("dolu günlük kota görsel çözümlemeden önce reddedilir; ertesi gün açılır", async t => {
  const directory = mkdtempSync(join(tmpdir(), "sesli-upload-")), file = join(directory, "test.db");
  const app = await createApp(file), db = openDatabase(file);
  t.after(async () => {
    await new Promise(resolve => app.io.close(resolve)); await app.closed; await db.close();
    assert.equal(dirname(directory), tmpdir()); rmSync(directory, { recursive: true });
  });
  await new Promise(resolve => app.server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + app.server.address().port;
  const signup = await fetch(url + "/api/account/signup", { method: "POST", headers: { Origin: url, "Content-Type": "application/json" }, body: JSON.stringify({ name: "UploadUser", password: "123456" }) });
  assert.equal(signup.status, 200);
  const cookie = signup.headers.get("set-cookie").split(";")[0];
  let now = Date.now(); t.mock.method(Date, "now", () => now);
  await db.prepare("UPDATE accounts SET upload_day=?,upload_bytes=? WHERE name=?").run(Math.floor(now/86400000), 10*1024*1024, "UploadUser");
  const upload = () => fetch(url + "/api/attachment/lounge", { method: "POST", headers: { Origin: url, Cookie: cookie, "Content-Type": "application/octet-stream" }, body: Buffer.from("89504e470d0a1a0a", "hex") });
  assert.equal((await upload()).status, 429);
  now += 86400000;
  assert.equal((await upload()).status, 400);
});
