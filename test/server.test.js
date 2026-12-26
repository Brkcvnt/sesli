import { test } from "node:test";
import assert from "node:assert/strict";
import { io as client } from "socket.io-client";
import { createApp } from "../server.js";
const once = (s, event) => new Promise((resolve) => s.once(event, resolve));
test(
  "oda izolasyonu, geçmiş, ses sinyali ve ayrılma",
  { timeout: 10000 },
  async (t) => {
    const { server, io } = await createApp(":memory:");
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${server.address().port}`;
    const clients = [];
    t.after(async () => {
      clients.forEach((c) => c.disconnect());
      await new Promise((r) => io.close(r));
    });
    async function user(name, room) {
      const response = await fetch(url + "/api/account/signup", {
        method: "POST",
        headers: {
          Origin: `http://127.0.0.1:${server.address().port}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name, password: "test-password-123" }),
      });
      const c = client(url, {
        extraHeaders: {
          Origin: `http://127.0.0.1:${server.address().port}`,
          Cookie: response.headers.get("set-cookie").split(";")[0],
        },
        forceNew: true,
      });
      clients.push(c);
      await once(c, "connect");
      await c.emitWithAck("register", name);
      await c.emitWithAck("join", room);
      return c;
    }
    const a = await user("Burak", "lounge"),
      b = await user("Dost", "lounge"),
      c = await user("Diğer", "gaming");
    let leaked = false;
    assert.equal(
      (await a.emitWithAck("profile", { status: "dnd", avatar: "" })).status,
      "dnd",
    );
    assert.ok(
      (
        await a.emitWithAck("profile", {
          status: "online",
          avatar: "data:image/svg+xml;base64,PHN2Zz4=",
        })
      ).error,
    );
    assert.equal((await b.emitWithAck("profile", null)).status, "online");
    c.on("message", () => (leaked = true));
    const message = once(b, "message");
    await a.emitWithAck("message", "<script>test</script>");
    assert.equal((await message).body, "<script>test</script>");
    const history = await b.emitWithAck("join", "lounge");
    assert.equal(history.length, 1);
    assert.ok(
      (await c.emitWithAck("reactMessage", { id: history[0].id, emoji: "👍" }))
        .error,
    );
    assert.deepEqual(
      await b.emitWithAck("reactMessage", { id: history[0].id, emoji: "👍" }),
      {},
    );
    assert.equal(
      (await b.emitWithAck("join", "lounge"))[0].reactions[0].count,
      1,
    );
    await b.emitWithAck("reactMessage", { id: history[0].id, emoji: "👍" });
    assert.equal(
      (await b.emitWithAck("join", "lounge"))[0].reactions.length,
      0,
    );
    assert.ok(
      (
        await c.emitWithAck("editMessage", {
          id: history[0].id,
          body: "yetkisiz",
        })
      ).error,
    );
    assert.deepEqual(
      await a.emitWithAck("editMessage", {
        id: history[0].id,
        body: "Düzenlenen mesaj",
      }),
      {},
    );
    assert.equal(
      (await b.emitWithAck("join", "lounge"))[0].body,
      "Düzenlenen mesaj",
    );
    assert.equal(
      await b.timeout(1000).emitWithAck("join", "silinmis-kanal"),
      null,
    );
    assert.equal((await b.emitWithAck("join", "lounge")).length, 1);
    assert.equal(leaked, false);
    await a.emitWithAck("voice", "game");
    await b.emitWithAck("voice", "salon");
    a.emit("signal", { to: b.id, data: { description: { type: "offer", sdp: "v=0\r\n" } } });
    await a.emitWithAck("voice", "salon");
    const signal = once(b, "signal");
    a.emit("signal", {
      to: b.id,
      data: { description: { type: "offer", sdp: "v=0\r\n" } },
    });
    assert.equal((await signal).from, a.id);
    await c.emitWithAck("voice", "salon");
    const otherSignal = once(b, "signal");
    c.emit("signal", { to: b.id, data: { description: { type: "offer", sdp: "v=0\r\n" } } });
    assert.equal((await otherSignal).from, c.id);
    const next = once(a, "state");
    await b.emitWithAck("join", "gaming");
    const state = await next;
    assert.equal(state.users.find((u) => u.id === b.id).voice, true);
    assert.equal(
      (await fetch(url + "/api/health").then((r) => r.json())).ok,
      true,
    );
    assert.match(await fetch(url).then((r) => r.text()), /Sesli/);
  },
);
