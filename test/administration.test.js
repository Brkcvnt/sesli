import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { io as client } from "socket.io-client";
import { createApp } from "../server.js";

test("yetkili modu tek sabit hesaba açık; yasaklama, silme ve mesaj yetkileri sunucuda korunur", async t => {
  const folder = mkdtempSync(join(tmpdir(), "sesli-admin-")), file = join(folder, "test.db");
  const previous = process.env.SESLI_OWNER_ACCOUNT;
  delete process.env.SESLI_OWNER_ACCOUNT;
  let app, url;
  const sockets = [];
  const start = async () => {
    app = await createApp(file);
    await new Promise(resolve => app.server.listen(0, "127.0.0.1", resolve));
    url = "http://127.0.0.1:" + app.server.address().port;
  };
  const stop = async () => { sockets.splice(0).forEach(socket => socket.disconnect()); await new Promise(resolve => app.io.close(resolve)); await app.closed; };
  t.after(async () => {
    await stop();
    if (previous === undefined) delete process.env.SESLI_OWNER_ACCOUNT; else process.env.SESLI_OWNER_ACCOUNT = previous;
    rmSync(folder, { recursive: true, force: true });
  });
  const request = async (path, cookie = "", body, origin = url) => {
    const res = await fetch(url + path, { method: body ? "POST" : "GET", headers: { cookie, Origin: origin, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
  const signup = async name => (await request("/api/account/signup", "", { name, password: "123456" })).cookie;
  const connect = async cookie => {
    const socket = client(url, { forceNew: true, ackTimeout: 3000, extraHeaders: { Origin: url, Cookie: cookie } }); sockets.push(socket);
    await new Promise(resolve => socket.once("connect", resolve)); await socket.emitWithAck("register", null); return socket;
  };
  await start();
  const first = await signup("First"), owner = await signup("admin"), member = await signup("Member");
  assert.equal((await request("/api/admin/access", first)).body.allowed, false);
  await stop();
  process.env.SESLI_OWNER_ACCOUNT = "admin";
  await start();
  const action = body => request("/api/admin", owner, body);
  assert.equal((await request("/api/admin/access", owner)).body.allowed, true);
  assert.equal((await request("/api/admin", first)).status, 403); // Legacy community admin is not the instance owner.
  assert.equal((await request("/api/admin", member, { action: "suspend", name: "First", confirm: "First", owner: true })).status, 403);
  assert.equal((await request("/api/admin", "", { action: "suspend", name: "First", confirm: "First" })).status, 403);
  assert.equal((await request("/api/admin", owner, { action: "suspend", name: "First", confirm: "First" }, "https://other.invalid")).status, 403);
  const listed = (await request("/api/admin", owner)).body.accounts;
  assert.ok(listed.length === 3 && listed.every(row => Object.keys(row).sort().join() === "name,status,suspended"));
  assert.equal((await action({ action: "deleteAccount", name: "admin", confirm: "admin" })).status, 400);
  assert.equal((await action({ action: "suspend", name: "Member" })).status, 400);
  const socket = await connect(member), ownerSocket = await connect(owner);
  await socket.emitWithAck("join", "lounge");
  await ownerSocket.emitWithAck("join", "lounge");
  await socket.emitWithAck("message", "Uyenin mesaji");
  const history = await ownerSocket.emitWithAck("join", "lounge"), id = history[0].id;
  assert.equal((await action({ action: "deleteMessage", room: "gaming", id })).status, 200);
  assert.equal((await ownerSocket.emitWithAck("join", "lounge")).length, 1);
  assert.equal((await action({ action: "deleteMessage", room: "lounge", id })).status, 200);
  assert.equal((await ownerSocket.emitWithAck("join", "lounge")).length, 0);
  assert.equal((await action({ action: "clearMessages", room: "lounge", confirm: "yanlis" })).status, 400);
  const disconnected = new Promise(resolve => socket.once("disconnect", resolve));
  assert.equal((await action({ action: "suspend", name: "member", confirm: "Member" })).status, 200);
  await disconnected;
  assert.equal((await request("/api/account/login", "", { name: "Member", password: "123456" })).status, 400);
  assert.deepEqual((await request("/api/account/me", member, {})).body, {});
  await stop();
  delete process.env.SESLI_OWNER_ACCOUNT;
  await start(); // Owner pin and account ban survive a restart.
  assert.equal((await request("/api/admin/access", owner)).body.allowed, true);
  assert.equal((await request("/api/account/login", "", { name: "Member", password: "123456" })).status, 400);
  assert.equal((await action({ action: "restore", name: "Member", confirm: "Member" })).status, 200);
  const login = await request("/api/account/login", "", { name: "Member", password: "123456" });
  assert.equal(login.status, 200);
  const restored = await connect(login.cookie);
  const server = await restored.emitWithAck("manageServer", { name: "Korunacak sunucu" });
  assert.equal((await action({ action: "deleteAccount", name: "Member", confirm: "Member" })).status, 400);
  assert.equal((await action({ action: "deleteServer", server: "community", confirm: "Sesli Topluluğu" })).status, 400);
  assert.equal((await action({ action: "deleteServer", server: server.id, confirm: "Korunacak sunucu" })).status, 200);
  assert.equal((await request("/api/admin", owner)).body.rooms.some(room => room.server === server.id), false);
  const other = await connect(first);
  const shared = await other.emitWithAck("manageServer", { name: "Moderasyon testi" });
  const selected = await other.emitWithAck("selectServer", shared.id);
  const invite = selected.state.servers.find(server => server.id === shared.id).invite;
  await restored.emitWithAck("joinInvite", invite); await restored.emitWithAck("selectServer", shared.id);
  for (const [actionName, extra] of [["role", { role: "moderator" }], ["mute", { enabled: true }], ["deafen", { enabled: true }]]) {
    assert.equal((await action({ action: actionName, name: "Member", server: shared.id, ...extra })).status, 200);
  }
  const card = await restored.emitWithAck("userCard", { name: "Member", server: shared.id });
  assert.equal(card.role, "moderator"); assert.equal(card.serverMuted, true); assert.equal(card.serverDeafened, true);
  assert.equal((await action({ action: "ban", name: "Member", server: shared.id })).status, 200);
  const bannedLogin = await request("/api/account/login", "", { name: "Member", password: "123456" });
  const bannedSocket = await connect(bannedLogin.cookie);
  assert.ok((await bannedSocket.emitWithAck("joinInvite", invite)).error);
  assert.equal((await action({ action: "unban", name: "Member", server: shared.id })).status, 200);
  assert.equal((await bannedSocket.emitWithAck("joinInvite", invite)).id, shared.id);
  assert.equal((await action({ action: "deleteAccount", name: "Member", confirm: "Member" })).status, 200);
  assert.equal((await request("/api/admin", owner)).body.accounts.some(row => row.name === "Member"), false);
  assert.equal((await request("/api/admin/access", first)).body.allowed, false);
});
