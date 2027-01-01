import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { io as client } from "socket.io-client";
import { createApp } from "../server.js";
import { openPostgres } from "../storage.js";
import { deleteAccountData } from "../accounts.js";

test("PostgreSQL: hesap silme kanal mesajlarını ve eklerini temizler", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  process.env.SESLI_MASTER_KEY ||= randomBytes(32).toString("base64");
  const app = await createApp(process.env.TEST_DATABASE_URL), db = await openPostgres(process.env.TEST_DATABASE_URL);
  const name = "Delete_" + randomBytes(4).toString("hex"), id = "delete_" + randomBytes(8).toString("hex");
  try {
    await db.prepare("INSERT INTO accounts(name) VALUES(?)").run(name);
    await db.prepare("INSERT INTO servers(id,name,owner) VALUES(?,?,?)").run(id, id, name);
    await db.prepare("INSERT INTO messages(id,room,name,author,body,time) VALUES(?,?,?,?,?,?)").run(id, "lounge", name, name, "personal", Date.now());
    await db.prepare("INSERT INTO attachments VALUES(?,?,?,?)").run(id, "personal.txt", "text/plain", Buffer.from("personal"));
    assert.ok((await deleteAccountData(db, name, true)).error);
    await db.prepare("DELETE FROM servers WHERE id=?").run(id);
    assert.equal((await deleteAccountData(db, name, true)).messages[0].id, id);
    assert.equal(await db.prepare("SELECT 1 FROM attachments WHERE message=?").get(id), undefined);
    assert.equal(await db.prepare("SELECT 1 FROM accounts WHERE name=?").get(name), undefined);
  } finally {
    await db.prepare("DELETE FROM messages WHERE id=?").run(id);
    await db.prepare("DELETE FROM servers WHERE id=?").run(id);
    await db.prepare("DELETE FROM accounts WHERE name=?").run(name);
    await new Promise(resolve => app.io.close(resolve)); await app.closed; await db.close();
  }
});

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
      await db.prepare("UPDATE accounts SET upload_day=?,upload_bytes=? WHERE name=?").run(Math.floor(Date.now()/86400000), 10*1024*1024, name);
      const quota = await fetch(url + "/api/attachment/" + room, {
        method: "POST", headers: { Origin: url, Cookie: cookie, "Content-Type": "application/octet-stream" }, body: Buffer.from("89504e470d0a1a0a", "hex"),
      });
      assert.equal(quota.status, 429);
      assert.equal((await quota.json()).error, "Günlük dosya yükleme kotan doldu.");
      await db.prepare("UPDATE accounts SET upload_bytes=0 WHERE name=?").run(name);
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

test(
  "PostgreSQL: uygulama hesabı özel şemada RLS açıkken çalışır",
  {
    skip: !process.env.TEST_DATABASE_URL,
    timeout: 30000,
  },
  async () => {
    process.env.SESLI_MASTER_KEY ||= randomBytes(32).toString("base64");
    const database = process.env.TEST_DATABASE_URL;
    const db = await openPostgres(database);
    const role = "sesli_role_" + randomBytes(5).toString("hex");
    const owner = (
      await db.prepare("SELECT current_user AS name").get()
    ).name.replace(/"/g, '""');
    const tables = (
      await db
        .prepare("SELECT tablename FROM pg_tables WHERE schemaname='sesli'")
        .all()
    ).map((row) => row.tablename.replace(/"/g, '""'));
    assert.equal(tables.length, 19);
    assert.ok(tables.includes("instance_owner"));
    assert.ok(tables.includes("server_profiles") && tables.includes("server_bans"));
    let app;
    try {
      await db.exec(
        `CREATE ROLE ${role} LOGIN PASSWORD 'test-fixture-only' NOSUPERUSER NOCREATEDB NOCREATEROLE; GRANT USAGE,CREATE ON SCHEMA sesli TO ${role};`,
      );
      for (const table of tables)
        await db.exec(
          `ALTER TABLE sesli."${table}" ENABLE ROW LEVEL SECURITY; ALTER TABLE sesli."${table}" OWNER TO ${role}`,
        );
      const address = new URL(database);
      address.username = role;
      address.password = "test-fixture-only";
      app = await createApp(address.toString());
      await new Promise((resolve) =>
        app.server.listen(0, "127.0.0.1", resolve),
      );
      const url = `http://127.0.0.1:${app.server.address().port}`;
      assert.equal(
        (await (await fetch(url + "/api/health")).json()).storage,
        "postgresql",
      );
      const call = (action, cookie = "") =>
        fetch(url + "/api/account/" + action, {
          method: "POST",
          headers: {
            Origin: url,
            Cookie: cookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ name: role, password: "123456" }),
        });
      const created = await call("signup");
      assert.equal(created.status, 200);
      assert.equal(
        (await call("delete", created.headers.get("set-cookie").split(";")[0]))
          .status,
        200,
      );
      const limited = await openPostgres(address.toString());
      try {
        await assert.rejects(
          limited.exec("CREATE SCHEMA forbidden_for_app"),
          /permission denied/,
        );
      } finally {
        await limited.close();
      }
    } finally {
      if (app) {
        await new Promise((resolve) => app.io.close(resolve));
        await app.closed;
      }
      for (const table of tables)
        await db.exec(`ALTER TABLE sesli."${table}" OWNER TO "${owner}"`);
      await db.exec(
        `REVOKE ALL ON SCHEMA sesli FROM ${role}; DROP ROLE ${role}`,
      );
      await db.close();
    }
  },
);
