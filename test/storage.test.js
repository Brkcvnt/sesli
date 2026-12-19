import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server.js";
import { openDatabase, secretVault } from "../storage.js";
import { eventBudget } from "../limits.js";

test("SQLite bağlantısı, statement önbelleği ve şifreli anahtarın yeniden açılması", () => {
  const directory = mkdtempSync(join(tmpdir(), "sesli-storage-"));
  const file = join(directory, "test.db");
  const db = openDatabase(file);
  try {
    assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
    assert.equal(db.prepare("PRAGMA journal_mode").get().journal_mode, "wal");
    assert.equal(db.prepare("SELECT 1"), db.prepare("SELECT 1"));
    const sealed = secretVault(file).seal("functional-test-secret");
    assert.equal(sealed.includes("functional-test-secret"), false);
    assert.equal(secretVault(file).open(sealed), "functional-test-secret");
  } finally { db.close(); rmSync(directory, { recursive: true }); }
});

test("olay bütçesi sınırlıdır ve bekleyince yenilenir", () => {
  let time = 0;
  const allow = eventBudget(() => time);
  for (let i = 0; i < 10; i++) assert.equal(allow("manageServer"), true);
  assert.equal(allow("manageServer"), false);
  assert.equal(allow("signal"), true);
  time += 6000;
  assert.equal(allow("manageServer"), true);
});

test("oturum restartta korunur; kullanıcı adları ve hesap silme tutarlıdır", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "sesli-session-"));
  const file = join(directory, "test.db");
  let app = createApp(file);
  let url;
  const listen = async () => { await new Promise((r) => app.server.listen(0, "127.0.0.1", r)); url = `http://127.0.0.1:${app.server.address().port}`; };
  const close = () => new Promise((r) => app.io.close(r));
  t.after(async () => { await close(); rmSync(directory, { recursive: true }); });
  await listen();
  const call = (action, body, cookie = "", origin = url) => fetch(url + "/api/account/" + action, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin, cookie }, body: JSON.stringify(body),
  });
  assert.equal((await call("signup", { name: "Alice", password: "12345" })).status, 400);
  const created = await call("signup", { name: "Alice", password: "123456" });
  assert.equal(created.status, 200);
  const cookie = created.headers.get("set-cookie").split(";")[0];
  assert.equal((await call("signup", { name: "alice", password: "123456" })).status, 400);
  assert.deepEqual(await (await call("login", { name: "ALICE", password: "123456" })).json(), { name: "Alice" });
  assert.equal((await call("me", {}, cookie, "https://untrusted.example")).status, 400);
  await close();
  app = createApp(file);
  await listen();
  assert.equal((await (await call("me", {}, cookie)).json()).name, "Alice");
  assert.equal((await call("delete", { password: "123456" }, cookie)).status, 200);
  const db = new DatabaseSync(file);
  try {
    assert.equal(db.prepare("SELECT count(*) n FROM admins").get().n, 0);
    assert.equal(db.prepare("SELECT count(*) n FROM sessions").get().n, 0);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally { db.close(); }
});
