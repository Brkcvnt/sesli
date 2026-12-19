import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { io as client } from "socket.io-client";
import { createApp } from "../server.js";

test(
  "her kullanıcı sunucu oluşturur; sahiplik, kanal ayrımı ve kalıcılık korunur",
  { timeout: 15000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "sesli-servers-"));
    const file = join(directory, "test.db");
    const legacy = new DatabaseSync(file);
    legacy.exec(
      "CREATE TABLE rooms(id TEXT PRIMARY KEY,name TEXT UNIQUE); INSERT INTO rooms VALUES('legacy','eski');",
    );
    legacy.close();
    let app = await createApp(file);
    const close = () => new Promise((resolve) => app.io.close(resolve));
    const clients = [];
    t.after(async () => {
      clients.forEach((c) => c.disconnect());
      await close();
      rmSync(directory, { recursive: true });
    });
    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${app.server.address().port}`;
    async function user(name) {
      const res = await fetch(url + "/api/account/signup", {
        method: "POST",
        headers: {
          Origin: `http://127.0.0.1:${app.server.address().port}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name, password: "123456" }),
      });
      const c = client(url, {
        forceNew: true,
        ackTimeout: 2000,
        extraHeaders: {
          Origin: `http://127.0.0.1:${app.server.address().port}`,
          Cookie: res.headers.get("set-cookie").split(";")[0],
        },
      });
      c.cookie = res.headers.get("set-cookie").split(";")[0];
      clients.push(c);
      c.on("state", (state) => {
        c.snapshot = state;
      });
      c.on("servers", (servers) => {
        c.servers = servers;
      });
      await new Promise((resolve) => c.once("connect", resolve));
      c.registration = await c.timeout(2000).emitWithAck("register", name);
      c.servers = c.registration.state.servers;
      await c.timeout(2000).emitWithAck("join", "lounge");
      return c;
    }
    const administrator = await user("Yonetici");
    const owner = await user("SunucuSahibi");
    const other = await user("DigerKullanici");
    assert.equal(owner.registration.admin, false);
    assert.equal(other.registration.admin, false);
    assert.equal(
      owner.snapshot.rooms.find((r) => r.id === "legacy").server,
      "community",
    );
    assert.ok((await owner.emitWithAck("manageServer", { name: " " })).error);
    assert.ok(
      (await owner.emitWithAck("manageServer", { name: "x".repeat(33) })).error,
    );
    const first = await owner.emitWithAck("manageServer", {
      name: "Oyun Ekibi",
    });
    const second = await other.emitWithAck("manageServer", {
      name: "Oyun Ekibi",
    });
    const third = await owner.emitWithAck("manageServer", {
      name: "İkinci Sunucum",
    });
    assert.ok(first.id && second.id && third.id);
    assert.equal(
      owner.servers.some((s) => s.id === second.id),
      false,
    );
    assert.equal(
      other.servers.some((s) => s.id === first.id),
      false,
    );
    assert.ok((await other.emitWithAck("selectServer", first.id)).error);
    assert.ok(
      (await administrator.emitWithAck("selectServer", first.id)).error,
    );
    assert.ok((await other.emitWithAck("joinInvite", "gecersiz-davet")).error);
    const channels = (await owner.emitWithAck("selectServer", first.id)).state
      .rooms;
    const text = channels.find((r) => r.kind === "text").id;
    const voice = channels.find((r) => r.kind === "voice").id;
    const secondText = (
      await other.emitWithAck("selectServer", second.id)
    ).state.rooms.find((r) => r.kind === "text").id;
    await owner.emitWithAck("join", text);
    await other.emitWithAck("join", secondText);
    assert.ok(owner.snapshot.rooms.every((r) => r.server === first.id));
    assert.ok(owner.snapshot.users.every((u) => u.server === first.id));
    const unrelatedUpdates = [];
    app.io.sockets.sockets.get(other.id).onAnyOutgoing((event) => {
      if (event === "state" || event === "settings")
        unrelatedUpdates.push(event);
    });
    assert.ok(
      (await other.emitWithAck("manageServer", { id: first.id })).error,
    );
    assert.ok(await other.emitWithAck("manage", { id: text }));
    assert.ok((await other.emitWithAck("voice", voice)).error);
    assert.ok(await owner.emitWithAck("manage", { id: text }));
    assert.equal(
      await owner.emitWithAck("manage", { name: "yeni", kind: "text" }),
      null,
    );
    assert.equal(unrelatedUpdates.length, 0);
    assert.deepEqual(
      await owner.emitWithAck("settings", {
        noise: false,
        quality: 1080,
        shareAudio: true,
      }),
      {},
    );
    assert.ok(
      (
        await other.emitWithAck("settings", {
          noise: "false",
          quality: 720,
          shareAudio: false,
        })
      ).error,
    );
    assert.equal(unrelatedUpdates.length, 0);
    const mirror = client(url, {
      forceNew: true,
      ackTimeout: 2000,
      extraHeaders: {
        Origin: `http://127.0.0.1:${app.server.address().port}`,
        Cookie: owner.cookie,
      },
    });
    clients.push(mirror);
    await new Promise((resolve) => mirror.once("connect", resolve));
    const restored = await mirror.emitWithAck("register", "SunucuSahibi");
    assert.equal(restored.settings.noise, false);
    assert.equal(restored.settings.quality, 1080);
    assert.equal(restored.settings.shareAudio, true);
    assert.equal(restored.settings.server, first.id);
    assert.equal(
      restored.state.servers.some((s) => s.id === second.id),
      false,
    );
    const passwordChanged = await fetch(url + "/api/account/password", {
      method: "POST",
      headers: {
        Origin: `http://127.0.0.1:${app.server.address().port}`,
        "Content-Type": "application/json",
        Cookie: owner.cookie,
      },
      body: JSON.stringify({ password: "123456", next: "654321" }),
    });
    assert.equal(passwordChanged.status, 200);
    assert.equal(other.connected, true);
    assert.equal(unrelatedUpdates.length, 0);
    assert.equal(
      await other.emitWithAck("manage", { name: "yeni", kind: "text" }),
      null,
    );
    const received = [];
    other.on("message", (message) => received.push(message));
    await owner.emitWithAck("message", "Birinci sunucu");
    assert.deepEqual(await other.emitWithAck("join", secondText), []);
    assert.equal(received.length, 0);
    const invite = owner.servers.find((s) => s.id === first.id).invite;
    assert.equal((await other.emitWithAck("joinInvite", invite)).id, first.id);
    await other.emitWithAck("selectServer", first.id);
    assert.equal(
      (await other.emitWithAck("join", text))[0].body,
      "Birinci sunucu",
    );
    assert.ok((await owner.emitWithAck("leaveServer", first.id)).error);
    assert.deepEqual(await other.emitWithAck("leaveServer", first.id), {});
    assert.ok((await other.emitWithAck("selectServer", first.id)).error);
    assert.equal((await other.emitWithAck("joinInvite", invite)).id, first.id);
    await other.emitWithAck("selectServer", first.id);
    await other.emitWithAck("join", text);
    await owner.emitWithAck("voice", voice);
    await other.emitWithAck("voice", voice);
    const closed = new Promise((resolve) =>
      other.once("serverClosed", resolve),
    );
    assert.deepEqual(
      await owner.emitWithAck("manageServer", { id: first.id }),
      {},
    );
    await closed;
    assert.equal(
      other.snapshot.users.find((u) => u.id === other.id).voice,
      false,
    );
    assert.equal(
      other.snapshot.users.find((u) => u.id === other.id).server,
      "community",
    );
    assert.equal(await other.emitWithAck("join", text), null);
    assert.equal(
      other.snapshot.rooms.some((r) => r.server === first.id),
      false,
    );
    assert.ok(
      (await owner.emitWithAck("manageServer", { id: "community" })).error,
    );
    clients.forEach((c) => c.disconnect());
    await close();
    app = await createApp(file);
    const saved = new DatabaseSync(file);
    try {
      assert.equal(
        saved
          .prepare("SELECT count(*) AS n FROM servers WHERE id=?")
          .get(first.id).n,
        0,
      );
      assert.equal(
        saved
          .prepare("SELECT count(*) AS n FROM rooms WHERE server=?")
          .get(first.id).n,
        0,
      );
      assert.equal(
        saved.prepare("SELECT name FROM servers WHERE id=?").get(second.id)
          .name,
        "Oyun Ekibi",
      );
      assert.equal(
        saved
          .prepare("SELECT count(*) AS n FROM rooms WHERE server=?")
          .get(second.id).n,
        3,
      );
      assert.equal(
        saved
          .prepare("SELECT quality FROM account_settings WHERE name=?")
          .get("SunucuSahibi").quality,
        1080,
      );
      assert.equal(
        saved
          .prepare(
            "SELECT count(*) AS n FROM server_members WHERE server=? AND name=?",
          )
          .get(second.id, "SunucuSahibi").n,
        0,
      );
    } finally {
      saved.close();
    }
  },
);
