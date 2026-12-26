import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../storage.js";
import { roomChanges } from "../rooms.js";

test("kanal belleği yalnızca COMMIT sonrası değişir; hata ve eşzamanlı yazılar tutarlıdır", async t => {
  const db = openDatabase(":memory:"); t.after(() => db.close());
  await db.exec(`CREATE TABLE servers(id TEXT PRIMARY KEY); INSERT INTO servers VALUES('one');
    CREATE TABLE rooms(id TEXT PRIMARY KEY,name TEXT,server TEXT REFERENCES servers(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED);
    INSERT INTO rooms VALUES('first','old','one');`);
  const rooms = await db.prepare("SELECT * FROM rooms").all(), original = rooms[0];
  const change = roomChanges(db, rooms);
  await assert.rejects(change(() => db.prepare("INSERT INTO rooms VALUES('bad','bad','missing')").run()));
  assert.deepEqual(rooms.map(room => ({ ...room })), [{ id: "first", name: "old", server: "one" }]);
  assert.equal(await db.prepare("SELECT 1 FROM rooms WHERE id='bad'").get(), undefined);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const first = change(async () => { await db.prepare("UPDATE rooms SET name='new'").run(); await gate; });
  const second = change(() => db.prepare("INSERT INTO rooms VALUES('second','second','one')").run());
  assert.equal(rooms[0].name, "old"); release(); await Promise.all([first, second]);
  assert.equal(rooms[0], original); assert.equal(original.name, "new");
  assert.deepEqual(rooms.map(room => ({ ...room })), (await db.prepare("SELECT * FROM rooms").all()).map(room => ({ ...room })));
  await change(() => db.prepare("DELETE FROM servers WHERE id='one'").run());
  assert.deepEqual(rooms, []);
});
