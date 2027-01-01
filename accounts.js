import { recoveryCodes, consumeRecovery } from "./recovery.js";
import { logError } from "./logger.js";
import { openDatabase, openPostgres, secretVault } from "./storage.js";
import { randomBytes, createHash } from "node:crypto";
import { parseCookie } from "cookie";
import argon from "argon2";
import { TOTP, Secret } from "otpauth";
import { rateLimit } from "express-rate-limit";
import express from "express";
import helmet from "helmet";
import { eventBudget } from "./limits.js";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const token = (req) =>
  digest(parseCookie(req.headers.cookie || "").sesli || "");
const lifetime = 86400000 * 7;
const dummyPassword = argon.hash(randomBytes(32));
export const trustedOrigin = (req) => {
  const expected =
    process.env.PUBLIC_URL ||
    `${req.secure ? "https" : "http"}://${req.headers.host}`;
  try {
    return req.headers.origin === new URL(expected).origin;
  } catch (error) {
    logError("accounts.origin", error);
    return false;
  }
};

export async function deleteAccountData(db, name, remote) {
  return db.transaction(async () => {
    // Lock the parent before checking ownership so a concurrent server creation cannot leave an orphan.
    await db.prepare("SELECT name FROM accounts WHERE name=?" + (remote ? " FOR UPDATE" : "")).get(name);
    if (await db.prepare("SELECT 1 FROM instance_owner WHERE name=?").get(name))
      return { error: "Uygulama sahibinin hesabı bu panelden silinemez." };
    if (await db.prepare("SELECT 1 FROM servers WHERE owner=?").get(name))
      return { error: "Önce sahibi olduğun sunucuları sil. Diğer üyelerin verilerini bu işlemle silmiyoruz." };
    const messages = await db.prepare("SELECT id,room FROM messages WHERE author=? OR name=?").all(name, name);
    await db.prepare("DELETE FROM messages WHERE author=? OR name=?").run(name, name);
    await db.prepare("DELETE FROM accounts WHERE name=?").run(name);
    return { messages };
  });
}

export async function accounts(app, io, file) {
  const remote = /^postgres(?:ql)?:\/\//.test(file);
  if (remote && !process.env.SESLI_MASTER_KEY)
    throw Error("PostgreSQL için kalıcı SESLI_MASTER_KEY gerekli.");
  const db = remote ? await openPostgres(file) : openDatabase(file);
  const vault = secretVault(file);
  await db.exec(`
 CREATE TABLE IF NOT EXISTS accounts(name TEXT PRIMARY KEY, password TEXT, secret TEXT, last BIGINT DEFAULT -1);
 CREATE TABLE IF NOT EXISTS recovery_codes(name TEXT NOT NULL REFERENCES accounts(name) ON DELETE CASCADE,salt TEXT NOT NULL,hash TEXT NOT NULL,PRIMARY KEY(name,hash));
 CREATE TABLE IF NOT EXISTS admins(name TEXT PRIMARY KEY REFERENCES accounts(name) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS instance_owner(slot INTEGER PRIMARY KEY CHECK(slot=1),name TEXT NOT NULL UNIQUE REFERENCES accounts(name) ON DELETE RESTRICT);
 CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,name TEXT UNIQUE);
 `);
  if ((await db.columns("accounts")).includes("recovery"))
    await db.exec("ALTER TABLE accounts DROP COLUMN recovery");
  for (const column of ["auth_failures", "auth_until"])
    if (!(await db.columns("accounts")).includes(column)) await db.exec(`ALTER TABLE accounts ADD COLUMN ${column} BIGINT NOT NULL DEFAULT 0`);
  for (const column of ["upload_day", "upload_bytes"])
    if (!(await db.columns("accounts")).includes(column)) await db.exec(`ALTER TABLE accounts ADD COLUMN ${column} BIGINT NOT NULL DEFAULT 0`);
  if (!(await db.columns("accounts")).includes("suspended")) await db.exec("ALTER TABLE accounts ADD COLUMN suspended BIGINT NOT NULL DEFAULT 0");
  const suspended = new Set((await db.prepare("SELECT name FROM accounts WHERE suspended=1").all()).map(row => row.name));
  await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS account_name_nocase ON accounts(lower(name));
    CREATE TABLE IF NOT EXISTS sessions(
      key TEXT PRIMARY KEY, name TEXT NOT NULL REFERENCES accounts(name) ON DELETE CASCADE,
      created BIGINT NOT NULL, until BIGINT NOT NULL, pending TEXT);
    CREATE INDEX IF NOT EXISTS session_name ON sessions(name);
    CREATE INDEX IF NOT EXISTS session_until ON sessions(until);`);
  for (const row of await db
    .prepare("SELECT name,secret FROM accounts WHERE secret IS NOT NULL")
    .all()) {
    if (!row.secret.startsWith("v1:"))
      await db
        .prepare("UPDATE accounts SET secret=? WHERE name=?")
        .run(vault.seal(row.secret), row.name);
    else vault.open(row.secret); // Fail before serving if the stored key cannot be decrypted.
  }
  await db.prepare("DELETE FROM sessions WHERE until<=?").run(Date.now());
  const sessions = new Map();
  for (const row of await db.prepare("SELECT * FROM sessions").all())
    sessions.set(row.key, {
      ...row,
      pending: row.pending ? vault.open(row.pending) : undefined,
    });
  const save = async (key, session) => {
    await db
      .prepare(
        `INSERT INTO sessions(key,name,created,until,pending) VALUES(?,?,?,?,?)
      ON CONFLICT(key) DO UPDATE SET pending=excluded.pending`,
      )
      .run(
        key,
        session.name,
        session.created,
        session.until,
        session.pending ? vault.seal(session.pending) : null,
      );
    sessions.set(key, session);
  };
  async function revoke(key) {
    if (!sessions.has(key)) return;
    sessions.delete(key);
    await db.prepare("DELETE FROM sessions WHERE key=?").run(key);
    io.in("session:" + key).disconnectSockets(true);
  }
  const timer = setInterval(() => {
    for (const [key, s] of sessions)
      if (s.until < Date.now())
        revoke(key).catch(error => logError("accounts.revoke", error));
  }, 30000);
  app.locals.revokeAccount = async (name, banned = false) => {
    if (banned) suspended.add(name); else suspended.delete(name);
    for (const [key, session] of sessions) if (session.name === name) await revoke(key);
  };
  timer.unref();
  io.httpServer.once("close", () => clearInterval(timer));
  const cookieOptions = (req) => ({
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    secure: !!(req.secure || process.env.PUBLIC_URL?.startsWith("https://")),
  });
  app.locals.identity = (req) => {
    const session = sessions.get(token(req));
    return session?.until > Date.now() && !suspended.has(session.name) ? session.name : null;
  };
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          mediaSrc: ["'self'", "blob:"],
          connectSrc: ["'self'"],
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        },
      },
    }),
  );
  app.use("/api", express.json({ limit: "4kb" }));
  app.use(
    "/api/account",
    rateLimit({
      windowMs: 60000,
      limit: 30,
      skip: req => ["/me", "/logout"].includes(req.path),
      message: { error: "Bir dakika sonra tekrar dene." },
    }),
  );
  app.post("/api/account/:action", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const fail = (error = "Ad, parola veya kod geçersiz.") =>
      res.status(400).json({ error });
    if (
      !req.is("application/json") ||
      req.headers["sec-fetch-site"] === "cross-site" ||
      !trustedOrigin(req)
    )
      return fail();
    const action = req.params.action,
      key = token(req),
      session = sessions.get(key);
    const { name, password, code = "", next } = req.body || {};
    const active = session?.until > Date.now();
    const user = active ? session.name : name;
    const read = async () =>
      await db
        .prepare("SELECT * FROM accounts WHERE lower(name)=lower(?)")
        .get(user);
    if (action === "logout") {
      await revoke(key);
      res.clearCookie("sesli", cookieOptions(req));
      return res.json({});
    }
    if (action === "me")
      return res.json(
        active
          ? {
              name: user,
              mfa: !!(await read())?.secret,
              sessions: [...sessions.values()]
                .filter((s) => s.name === user)
                .map((s) => ({ created: s.created, current: s === session })),
            }
          : {},
      );
    if (
      typeof user !== "string" ||
      !/^[\p{L}\d_-]{3,24}$/u.test(user) ||
      typeof password !== "string" ||
      password.length === 0 ||
      password.length > 128 ||
      typeof code !== "string"
    )
      return fail(
        "Ad 3–24 harf, rakam, _ veya - içermeli. Parola boş olmamalı ve en fazla 128 karakter olmalı.",
      );
    const account = await read();
    if (suspended.has(user) || account?.suspended) return fail();
    if (action === "signup" && !active) {
      if (password.length < 6)
        return fail("Yeni parola 6–128 karakter olmalı.");
      if (account) return fail("Hesap oluşturulamadı. Bilgilerini kontrol et.");
      const hash = await argon.hash(password);
      if (
        !(
          await db
            .prepare(
              "INSERT INTO accounts(name,password) VALUES(?,?) ON CONFLICT DO NOTHING",
            )
            .run(user, hash)
        ).changes
      )
        return fail("Hesap oluşturulamadı. Bilgilerini kontrol et.");
      if (
        !process.env.PUBLIC_URL &&
        (await db.prepare("SELECT count(*) AS n FROM accounts").get()).n === 1
      )
        await db.prepare("INSERT INTO admins VALUES(?)").run(user);
    } else {
      if (account) {
        const now = Date.now();
        const attempt = await db.prepare(`UPDATE accounts SET auth_failures=auth_failures+1,
          auth_until=CASE WHEN auth_failures<4 THEN 0 ELSE CAST(? AS BIGINT) + CASE WHEN auth_failures<9 THEN 30000 WHEN auth_failures<14 THEN 60000 WHEN auth_failures<19 THEN 120000 WHEN auth_failures<24 THEN 300000 ELSE 900000 END END
          WHERE name=? AND auth_until<=?`).run(now, account.name, now);
        if (!attempt.changes) {
          res.set("Retry-After", String(Math.max(1, Math.ceil((account.auth_until-now)/1000))));
          return res.status(429).json({ error: "Çok fazla deneme. Bir süre sonra tekrar dene." });
        }
      }
      if (
        !(await argon.verify(
          account?.password || (await dummyPassword),
          password,
        )) ||
        !account ||
        (await read())?.password !== account.password
      )
        return fail();
      if (action !== "login" && (!active || sessions.get(key) !== session))
        return fail();
      const current = await read();
      const verify = (secret) => {
        const delta = new TOTP({ secret: Secret.fromBase32(secret) }).validate({
          token: code,
          window: 1,
        });
        return delta === null ? null : Math.floor(Date.now() / 30000) + delta;
      };
      let backupCodes;
      if (current.secret && !await consumeRecovery(db, current.name, current.secret, code)) {
        const step = verify(vault.open(current.secret));
        if (
          step === null ||
          !(
            await db
              .prepare(
                "UPDATE accounts SET last=? WHERE name=? AND last<? AND secret=?",
              )
              .run(step, current.name, step, current.secret)
          ).changes
        )
          return fail("Yeni doğrulama kodunu gir.");
      }
      if (action === "setup" && !current.secret) {
        await db.prepare("UPDATE accounts SET auth_failures=0,auth_until=0 WHERE name=?").run(current.name);
        session.pending = new Secret().base32;
        await save(key, session);
        return res.json({ secret: session.pending });
      }
      if (
        action === "enable" &&
        !current.secret &&
        session.pending
      ) {
        const verifiedStep = verify(session.pending);
        if (verifiedStep === null) return fail();
        const generated = recoveryCodes();
        const enabled = await db.transaction(async () => {
          const result = await db.prepare("UPDATE accounts SET secret=?,last=? WHERE name=? AND secret IS NULL")
            .run(vault.seal(session.pending), verifiedStep, current.name);
          if (!result.changes) return false;
          for (const value of generated) await db.prepare("INSERT INTO recovery_codes(name,salt,hash) VALUES(?,?,?)").run(current.name, value.salt, value.hash);
          return true;
        });
        if (!enabled) return fail("İki adımlı doğrulama değişti. Yeniden giriş yap.");
        backupCodes = generated.map(value => value.code);
        delete session.pending;
        await save(key, session);
      } else if (action === "disable" && current.secret) {
        await db.transaction(async () => {
          await db.prepare("UPDATE accounts SET secret=NULL,last=-1 WHERE name=?").run(current.name);
          await db.prepare("DELETE FROM recovery_codes WHERE name=?").run(current.name);
        });
      } else if (action === "delete") {
        const result = await deleteAccountData(db, current.name, remote);
        if (result.error) return fail(result.error);
        for (const id of io.sockets.adapter.rooms.get("account:" + current.name) || []) {
          const activeSocket = io.sockets.sockets.get(id);
          if (activeSocket) activeSocket.data.accountDeleted = true;
        }
        for (const message of result.messages) io.to(message.room).emit("messageChanged", { id: message.id, body: null });
        res.clearCookie("sesli", cookieOptions(req));
      } else if (
        action === "password" &&
        typeof next === "string" &&
        next.length >= 6 &&
        next.length <= 128
      ) {
        const hash = await argon.hash(next);
        if (
          !sessions.has(key) ||
          !(
            await db
              .prepare(
                "UPDATE accounts SET password=? WHERE name=? AND password=?",
              )
              .run(hash, current.name, current.password)
          ).changes
        )
          return fail();
      } else if (!["login", "others"].includes(action)) return fail();
      await db.prepare("UPDATE accounts SET auth_failures=0,auth_until=0 WHERE name=?").run(current.name);
      if (action !== "login") {
        for (const [id, s] of sessions)
          if (s.name === current.name && (id !== key || action === "delete"))
            await revoke(id);
        return res.json(backupCodes ? { recoveryCodes: backupCodes } : {});
      }
    }
    await revoke(key);
    const raw = randomBytes(32).toString("hex");
    const canonicalName = (await read()).name;
    if (suspended.has(canonicalName)) return fail();
    await save(digest(raw), {
      name: canonicalName,
      created: Date.now(),
      until: Date.now() + lifetime,
    });
    res.cookie("sesli", raw, {
      ...cookieOptions(req),
      maxAge: lifetime,
    });
    res.json({ name: canonicalName });
  });
  io.use((socket, done) => {
    const key = token(socket.request),
      session = sessions.get(key);
    if (!trustedOrigin(socket.request)) return done(new Error("Origin"));
    if (!session || session.until <= Date.now() || suspended.has(session.name))
      return done(new Error("Giriş gerekli"));
    socket.data = { key, name: session.name };
    done();
  });
  const budgets = new Map();
  io.on("connection", (socket) => {
    socket.join("session:" + socket.data.key);
    let budget = budgets.get(socket.data.name);
    if (!budget) {
      budget = { allow: eventBudget(), sockets: 0 };
      budgets.set(socket.data.name, budget);
    }
    budget.sockets++;
    clearTimeout(budget.cleanup);
    socket.use((packet, next) => {
      if (budget.allow(packet[0])) return next();
      const ack = packet.at(-1);
      if (typeof ack === "function")
        ack(
          packet[0] === "manage"
            ? "Biraz yavaşla."
            : { error: "Biraz yavaşla; tekrar deneyebilirsin." },
        );
    });
    socket.once("disconnect", () => {
      if (--budget.sockets === 0) {
        budget.cleanup = setTimeout(
          () => budgets.delete(socket.data.name),
          60000,
        );
        budget.cleanup.unref();
      }
    });
  });
  return db;
}
