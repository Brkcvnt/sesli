import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { io as client } from "socket.io-client";
import { createApp } from "../server.js";
import { openPostgres } from "../storage.js";

test(
  "PostgreSQL: işlem geri alma, özel veriler ve oturum/mesaj kalıcılığı",
  {
    skip: !process.env.TEST_DATABASE_URL,
    timeout: 60000,
  },
  async (t) => {
    process.env.SESLI_MASTER_KEY = randomBytes(32).toString("base64");
    const database = process.env.TEST_DATABASE_URL;
    let app = await createApp(database);
    let url;
    const sockets = [];
    const listen = async () => {
      await new Promise((resolve) =>
        app.server.listen(0, "127.0.0.1", resolve),
      );
      url = `http://127.0.0.1:${app.server.address().port}`;
    };
    const close = async () => {
      sockets.splice(0).forEach((socket) => socket.disconnect());
      await new Promise((resolve) => app.io.close(resolve));
      await app.closed;
    };
    t.after(close);
    await listen();
    const call = (action, body, cookie = "") =>
      fetch(url + "/api/account/" + action, {
        method: "POST",
        headers: {
          Origin: url,
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify(body),
      });
    const name = "pg_" + randomBytes(6).toString("hex");
    const response = await call("signup", { name, password: "123456" });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (await call("signup", { name: name.toUpperCase(), password: "123456" }))
        .status,
      400,
    );
    const connect = async () => {
      const socket = client(url, {
        transports: ["websocket"],
        forceNew: true,
        ackTimeout: 10000,
        extraHeaders: { Origin: url, Cookie: cookie },
      });
      sockets.push(socket);
      await new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
      });
      const registered = await socket.emitWithAck("register", null);
      assert.equal(registered.settings.server, "community");
      return socket;
    };
    let socket = await connect();
    const created = await socket.emitWithAck("manageServer", {
      name: "PG kalıcı sunucu",
    });
    assert.ok(created.id);
    const state = (await socket.emitWithAck("selectServer", created.id)).state;
    const room = state.rooms.find((room) => room.kind === "text").id;
    assert.deepEqual(await socket.emitWithAck("join", room), []);
    const received = new Promise((resolve) => socket.once("message", resolve));
    assert.deepEqual(await socket.emitWithAck("message", "Kalıcı mesaj"), {
      ok: true,
    });
    const message = await received;
    assert.deepEqual(
      await socket.emitWithAck("reactMessage", { id: message.id, emoji: "👍" }),
      {},
    );
    assert.deepEqual(
      await socket.emitWithAck("editMessage", {
        id: message.id,
        body: "Düzenlenen mesaj",
      }),
      {},
    );
    const upload = await fetch(url + "/api/attachment/" + room, {
      method: "POST",
      headers: {
        Origin: url,
        Cookie: cookie,
        "Content-Type": "application/octet-stream",
        "X-File-Name": "pg.txt",
      },
      body: "Kalıcı dosya",
    });
    assert.equal(upload.status, 200);
    await socket.emitWithAck("selectServer", "community");
    await close();
    app = await createApp(database);
    await listen();
    assert.equal((await (await call("me", {}, cookie)).json()).name, name);
    socket = await connect();
    assert.equal(
      (await socket.emitWithAck("selectServer", created.id)).state.server,
      created.id,
    );
    const history = await socket.emitWithAck("join", room);
    assert.equal(
      history.find((entry) => entry.id === message.id).body,
      "Düzenlenen mesaj",
    );
    assert.deepEqual(
      history.find((entry) => entry.id === message.id).reactions,
      [{ emoji: "👍", count: 1 }],
    );
    const attachment = history.find((entry) => entry.attachment);
    assert.equal(
      await (
        await fetch(url + "/api/attachment/" + attachment.id, {
          headers: { Cookie: cookie },
        })
      ).text(),
      "Kalıcı dosya",
    );
    const db = await openPostgres(database);
    try {
      assert.equal(
        (
          await db
            .prepare("SELECT '?' AS literal, ?::bigint AS value")
            .get(1900000000000)
        ).value,
        1900000000000,
      );
      await assert.rejects(
        db.transaction(async () => {
          await db
            .prepare("UPDATE servers SET name=? WHERE id=?")
            .run("Geri alınmalı", created.id);
          throw Error("rollback check");
        }),
        /rollback check/,
      );
      assert.equal(
        (
          await db
            .prepare("SELECT name FROM servers WHERE id=?")
            .get(created.id)
        ).name,
        "PG kalıcı sunucu",
      );
      assert.deepEqual(
        await socket.emitWithAck("manageServer", { id: created.id }),
        {},
      );
      assert.equal(
        (await call("delete", { password: "123456" }, cookie)).status,
        200,
      );
      assert.equal(
        (
          await db
            .prepare("SELECT count(*) AS n FROM sessions WHERE name=?")
            .get(name)
        ).n,
        0,
      );
      assert.equal(
        (
          await db
            .prepare("SELECT count(*) AS n FROM server_members WHERE name=?")
            .get(name)
        ).n,
        0,
      );
    } finally {
      await db.close();
    }
  },
);
