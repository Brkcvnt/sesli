import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";
import { openDatabase } from "../storage.js";
import { deleteAccountData } from "../accounts.js";

test("hesap silme kişisel verileri atomik temizler ve diğer üyelerin verilerini korur", async () => {
  const directory = mkdtempSync(join(tmpdir(), "sesli-delete-")), file = join(directory, "test.db");
  const app = await createApp(file); // No port is opened.
  const db = openDatabase(file);
  try {
    await db.exec(`INSERT INTO accounts(name) VALUES('Alice'),('Bob');
      INSERT INTO servers(id,name,owner) VALUES('team','Ekip','Bob'),('owned','Kendi sunucum','Alice');
      INSERT INTO server_members VALUES('community','Alice');
      INSERT INTO admins VALUES('Alice');
      INSERT INTO sessions(key,name,created,until) VALUES('session','Alice',1,9999999999999);
      INSERT INTO account_settings(name) VALUES('Alice');
      INSERT INTO server_roles VALUES('community','Alice','moderator');
      INSERT INTO server_profiles(server,name,nickname,avatar) VALUES('community','Alice','Kişisel ad','avatar');
      INSERT INTO server_bans VALUES('team','Alice');
      INSERT INTO friendships VALUES('Alice','Bob',1);
      INSERT INTO blocks VALUES('Bob','Alice');
      INSERT INTO direct_messages VALUES('dm','Alice','Bob','Özel mesaj',1);
      INSERT INTO server_invitations VALUES('invite','team','Alice','Bob');
      INSERT INTO messages(id,room,name,author,body,time) VALUES('remove','lounge','Alice','Alice','Kişisel mesaj',1),('keep','lounge','Bob','Bob','Korunacak',2);
      INSERT INTO reactions VALUES('keep','Alice','👍'),('remove','Bob','❤️');`);
    await db.prepare("INSERT INTO attachments VALUES(?,?,?,?)").run("remove", "personal.txt", "text/plain", Buffer.from("personal"));
    assert.ok((await deleteAccountData(db, "Alice", false)).error);
    assert.ok(await db.prepare("SELECT 1 FROM messages WHERE id='remove'").get());
    await db.prepare("DELETE FROM servers WHERE id='owned'").run();
    await db.exec("CREATE TRIGGER reject_delete BEFORE DELETE ON accounts BEGIN SELECT RAISE(ABORT,'rollback test'); END;");
    await assert.rejects(deleteAccountData(db, "Alice", false));
    assert.ok(await db.prepare("SELECT 1 FROM messages WHERE id='remove'").get());
    assert.ok(await db.prepare("SELECT 1 FROM attachments WHERE message='remove'").get());
    await db.exec("DROP TRIGGER reject_delete;");
    assert.deepEqual((await deleteAccountData(db, "Alice", false)).messages.map(row => ({ ...row })), [{ id: "remove", room: "lounge" }]);
    for (const table of ["admins", "sessions", "account_settings", "server_members", "server_roles", "server_profiles", "server_bans", "friendships", "blocks", "direct_messages", "server_invitations", "attachments", "reactions"])
      assert.equal((await db.prepare("SELECT count(*) AS n FROM " + table).get()).n, 0, table);
    assert.deepEqual((await db.prepare("SELECT name FROM accounts").all()).map(row => row.name), ["Bob"]);
    assert.equal((await db.prepare("SELECT body FROM messages WHERE id='keep'").get()).body, "Korunacak");
    assert.equal((await db.prepare("SELECT owner FROM servers WHERE id='team'").get()).owner, "Bob");
  } finally {
    await new Promise(resolve => app.io.close(resolve)); await app.closed;
    await db.close(); rmSync(directory, { recursive: true, force: true });
  }
});
