import { test } from "node:test";
import assert from "node:assert/strict";
import { io as client } from "socket.io-client";
import { createApp } from "../server.js";

test(
  "arkadaşlık onayı, kişisel bildirimler ve davetle sunucuya katılım",
  { timeout: 10000 },
  async (t) => {
    const { server, io } = await createApp(":memory:");
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    const clients = [];
    t.after(async () => {
      clients.forEach((c) => c.disconnect());
      await new Promise((resolve) => io.close(resolve));
    });
    async function user(name) {
      const res = await fetch(url + "/api/account/signup", {
        method: "POST",
        headers: {
          Origin: `http://127.0.0.1:${server.address().port}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name, password: "123456" }),
      });
      const cookie = res.headers.get("set-cookie").split(";")[0];
      const socket = client(url, {
        extraHeaders: {
          Origin: `http://127.0.0.1:${server.address().port}`,
          Cookie: cookie,
        },
        forceNew: true,
        ackTimeout: 2000,
      });
      clients.push(socket);
      socket.cookie = cookie;
      await new Promise((resolve) => socket.once("connect", resolve));
      const info = await socket.emitWithAck("register", name);
      socket.social = info.social;
      socket.servers = info.state.servers;
      io.sockets.sockets.get(socket.id).onAnyOutgoing((event, value) => {
        if (event === "social") socket.social = value;
        if (event === "servers") socket.servers = value;
      });
      return socket;
    }
    const a = await user("Burak"),
      b = await user("Mert"),
      c = await user("Ece");
    assert.ok(
      (await a.emitWithAck("friend", { action: "request", name: "Burak" }))
        .error,
    );
    assert.deepEqual(
      await a.emitWithAck("friend", { action: "request", name: "Olmayan" }),
      {},
    );
    assert.deepEqual(
      await a.emitWithAck("friend", { action: "request", name: "Mert" }),
      {},
    );
    assert.equal(b.social.incoming[0].name, "Burak");
    assert.equal(c.social.incoming.length, 0);
    assert.ok(
      (await a.emitWithAck("friend", { action: "accept", name: "Mert" })).error,
    );
    assert.deepEqual(
      await b.emitWithAck("friend", { action: "accept", name: "Burak" }),
      {},
    );
    assert.deepEqual(a.social.friends, [{ name: "Mert", online: true }]);
    assert.deepEqual(
      await a.emitWithAck("directMessage", {
        name: "Mert",
        body: "Özel merhaba",
      }),
      {},
    );
    assert.equal(
      (await b.emitWithAck("directMessage", { name: "Burak" })).messages[0]
        .body,
      "Özel merhaba",
    );
    assert.ok((await c.emitWithAck("directMessage", { name: "Burak" })).error);
    const created = await a.emitWithAck("manageServer", {
      name: "Arkadaş sunucusu",
    });
    assert.ok(
      (
        await c.emitWithAck("inviteFriend", {
          name: "Mert",
          server: created.id,
        })
      ).error,
    );
    assert.deepEqual(
      await a.emitWithAck("inviteFriend", { name: "mErT", server: created.id }),
      {},
    );
    assert.equal(b.social.invitations[0].name, "Arkadaş sunucusu");
    assert.equal(
      b.servers.some((s) => s.id === created.id),
      false,
    );
    assert.ok((await b.emitWithAck("selectServer", created.id)).error);
    const invite = b.social.invitations[0].id;
    assert.ok(
      (await c.emitWithAck("answerInvite", { id: invite, accept: true })).error,
    );
    assert.equal(c.social.invitations.length, 0);
    assert.equal(
      (await b.emitWithAck("answerInvite", { id: invite, accept: true })).id,
      created.id,
    );
    assert.equal(
      (await b.emitWithAck("selectServer", created.id)).state.server,
      created.id,
    );
    await a.emitWithAck("selectServer", created.id);
    assert.ok(
      (await b.emitWithAck("serverRole", { name: "Burak", role: "moderator" }))
        .error,
    );
    assert.deepEqual(
      await a.emitWithAck("serverRole", { name: "Mert", role: "moderator" }),
      {},
    );
    assert.equal(
      await b.emitWithAck("manage", { name: "Mod kanalı", kind: "text" }),
      null,
    );
    assert.ok((await b.emitWithAck("manageServer", { id: created.id })).error);
    await a.emitWithAck("serverRole", { name: "Mert", role: "member" });
    assert.equal(
      typeof (await b.emitWithAck("manage", {
        name: "Yetkisiz kanal",
        kind: "text",
      })),
      "string",
    );
    const uploadRoom = (
      await a.emitWithAck("selectServer", created.id)
    ).state.rooms.find((r) => r.kind === "text").id;
    await a.emitWithAck("join", uploadRoom);
    const uploaded = new Promise((resolve) => a.once("message", resolve));
    assert.equal((await fetch(url + "/api/attachment/" + uploadRoom, {
      method: "POST", headers: { Origin: url, Cookie: a.cookie, "Sec-Fetch-Site": "cross-site" }, body: "blocked",
    })).status, 403);
    const upload = await fetch(url + "/api/attachment/" + uploadRoom, {
      method: "POST",
      headers: {
        Origin: url,
        Cookie: a.cookie,
        "Content-Type": "application/octet-stream",
        "X-File-Name": "test.txt",
      },
      body: "test attachment",
    });
    assert.equal(upload.status, 200);
    const attachment = await uploaded;
    assert.equal(attachment.attachment, "test.txt");
    assert.equal(
      (
        await fetch(url + "/api/attachment/" + attachment.id, {
          headers: { Cookie: c.cookie },
        })
      ).status,
      404,
    );
    const download = await fetch(url + "/api/attachment/" + attachment.id, {
      headers: { Cookie: b.cookie },
    });
    assert.equal(await download.text(), "test attachment");
    assert.match(download.headers.get("content-disposition"), /attachment/);
    assert.equal(b.social.invitations.length, 0);
    await a.emitWithAck("friend", { action: "block", name: "mert" });
    assert.ok((await a.emitWithAck("inviteFriend", { name: "MERT", server: created.id })).error);
    assert.deepEqual(
      a.social.blocked.map((p) => p.name),
      ["Mert"],
    );
    assert.equal(a.social.friends.length, 0);
    await b.emitWithAck("friend", { action: "request", name: "Burak" });
    assert.equal(a.social.incoming.length, 0);
    assert.ok(
      (await b.emitWithAck("directMessage", { name: "Burak", body: "engelli" }))
        .error,
    );
    await a.emitWithAck("friend", { action: "unblock", name: "Mert" });
    assert.equal(a.social.blocked.length, 0);
    await a.emitWithAck("friend", { action: "request", name: "Mert" });
    await b.emitWithAck("friend", { action: "accept", name: "Burak" });
    const second = await a.emitWithAck("manageServer", {
      name: "Diğer sunucu",
    });
    await a.emitWithAck("inviteFriend", { name: "Mert", server: second.id });
    const rejected = b.social.invitations[0].id;
    await b.emitWithAck("answerInvite", { id: rejected, accept: false });
    assert.ok((await b.emitWithAck("selectServer", second.id)).error);
    await a.emitWithAck("inviteFriend", { name: "Mert", server: second.id });
    await a.emitWithAck("manageServer", { id: second.id });
    assert.equal(b.social.invitations.length, 0);
    const removed = await fetch(url + "/api/account/delete", {
      method: "POST",
      headers: {
        Origin: `http://127.0.0.1:${server.address().port}`,
        "Content-Type": "application/json",
        Cookie: b.cookie,
      },
      body: JSON.stringify({ password: "123456" }),
    });
    assert.equal(removed.status, 200);
    assert.equal(a.social.friends.length, 0);
    assert.equal(c.connected, true);
  },
);
