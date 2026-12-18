import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { parseCookie } from "cookie";
import argon from "argon2";
import { TOTP, Secret } from "otpauth";
import { rateLimit } from "express-rate-limit";
import express from "express";
import helmet from "helmet";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const token = (req) =>
  digest(parseCookie(req.headers.cookie || "").sesli || "");
const lifetime = 86400000 * 7;

export function accounts(app, io, file) {
  mkdirSync("data", { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA secure_delete=ON;
 CREATE TABLE IF NOT EXISTS accounts(name TEXT PRIMARY KEY, password TEXT, secret TEXT, last INTEGER DEFAULT -1, recovery TEXT);
 CREATE TABLE IF NOT EXISTS admins(name TEXT PRIMARY KEY REFERENCES accounts(name) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,name TEXT UNIQUE);
 `);
  const sessions = new Map();
  function revoke(key) {
    sessions.delete(key);
    for (const socket of io.sockets.sockets.values())
      if (socket.data.key === key) socket.disconnect(true);
  }
  const timer = setInterval(() => {
    for (const [key, s] of sessions) if (s.until < Date.now()) revoke(key);
  }, 30000);
  timer.unref();
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { mediaSrc: ["'self'", "blob:"], connectSrc: ["'self'"] },
      },
    }),
  );
  app.use("/api", express.json({ limit: "4kb" }));
  app.use(
    "/api/account",
    rateLimit({
      windowMs: 60000,
      limit: 30,
      message: { error: "Bir dakika sonra tekrar dene." },
    }),
  );
  app.post("/api/account/:action", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const fail = (error = "Ad, parola veya kod geçersiz.") =>
      res.status(400).json({ error });
    if (
      !req.is("application/json") ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return fail();
    const action = req.params.action,
      key = token(req),
      session = sessions.get(key);
    const { name, password, code = "", next } = req.body || {};
    const active = session?.until > Date.now();
    const user = active ? session.name : name;
    const read = () =>
      db.prepare("SELECT * FROM accounts WHERE name=?").get(user);
    if (action === "logout") {
      revoke(key);
      res.clearCookie("sesli");
      return res.json({});
    }
    if (action === "me")
      return res.json(
        active
          ? {
              name: user,
              mfa: !!read()?.secret,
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
      password.length < 12 ||
      password.length > 128 ||
      typeof code !== "string"
    )
      return fail(
        "Ad 3–24 harf, rakam, _ veya - içermeli. Parola 12–128 karakter olmalı.",
      );
    const account = read();
    let recovery;
    if (action === "signup" && !active) {
      const hash = await argon.hash(password);
      recovery = randomBytes(16).toString("hex");
      if (
        !db
          .prepare(
            "INSERT OR IGNORE INTO accounts(name,password,recovery) VALUES(?,?,?)",
          )
          .run(user, hash, digest(recovery)).changes
      )
        return fail("Bu ad kullanımda.");
      if (
        !process.env.PUBLIC_URL &&
        db.prepare("SELECT count(*) AS n FROM accounts").get().n === 1
      )
        db.prepare("INSERT INTO admins VALUES(?)").run(user);
    } else {
      if (action === "reset" && !active) {
        if (!account || digest(code) !== account.recovery || account.secret)
          return fail(
            "Kurtarma kodunu kontrol et. İki adımlı hesaplarda doğrulayıcı gerekir.",
          );
        const hash = await argon.hash(password);
        recovery = randomBytes(16).toString("hex");
        if (
          !db
            .prepare(
              "UPDATE accounts SET password=?, recovery=? WHERE name=? AND recovery=? AND secret IS NULL",
            )
            .run(hash, digest(recovery), user, account.recovery).changes
        )
          return fail();
        for (const [id, s] of sessions) if (s.name === user) revoke(id);
        return res.json({ recovery });
      }
      if (
        !account ||
        !(await argon.verify(account.password, password)) ||
        read()?.password !== account.password
      )
        return fail();
      if (action !== "login" && (!active || sessions.get(key) !== session))
        return fail();
      const current = read();
      const verify = (secret) =>
        new TOTP({ secret: Secret.fromBase32(secret) }).validate({
          token: code,
          window: 0,
        }) === 0;
      if (current.secret) {
        const step = Math.floor(Date.now() / 30000);
        if (!verify(current.secret) || step <= current.last)
          return fail("Yeni doğrulama kodunu gir.");
        db.prepare("UPDATE accounts SET last=? WHERE name=?").run(step, user);
      }
      if (action === "setup" && !current.secret) {
        session.pending = new Secret().base32;
        return res.json({ secret: session.pending });
      }
      if (
        action === "enable" &&
        !current.secret &&
        session.pending &&
        verify(session.pending)
      ) {
        db.prepare("UPDATE accounts SET secret=?,last=? WHERE name=?").run(
          session.pending,
          Math.floor(Date.now() / 30000),
          user,
        );
        delete session.pending;
      } else if (action === "disable" && current.secret) {
        db.prepare("UPDATE accounts SET secret=NULL,last=-1 WHERE name=?").run(
          user,
        );
      } else if (action === "delete") {
        db.prepare("DELETE FROM accounts WHERE name=?").run(user);
      } else if (
        action === "password" &&
        typeof next === "string" &&
        next.length >= 12 &&
        next.length <= 128
      ) {
        const hash = await argon.hash(next);
        if (
          !sessions.has(key) ||
          !db
            .prepare(
              "UPDATE accounts SET password=? WHERE name=? AND password=?",
            )
            .run(hash, user, current.password).changes
        )
          return fail();
      } else if (!["login", "others"].includes(action)) return fail();
      if (action !== "login") {
        for (const [id, s] of sessions)
          if (s.name === user && (id !== key || action === "delete"))
            revoke(id);
        return res.json({});
      }
    }
    revoke(key);
    const raw = randomBytes(32).toString("hex");
    sessions.set(digest(raw), {
      name: user,
      created: Date.now(),
      until: Date.now() + lifetime,
    });
    res.cookie("sesli", raw, {
      httpOnly: true,
      sameSite: "strict",
      secure: req.secure || process.env.PUBLIC_URL?.startsWith("https://"),
      maxAge: lifetime,
    });
    res.json({ name: user, recovery });
  });
  io.use((socket, done) => {
    const key = token(socket.request),
      session = sessions.get(key);
    const origin = socket.handshake.headers.origin;
    if (
      origin &&
      origin !==
        (process.env.PUBLIC_URL || "http://" + socket.handshake.headers.host)
    )
      return done(new Error("Origin"));
    if (!session || session.until <= Date.now())
      return done(new Error("Giriş gerekli"));
    socket.data = { key, name: session.name };
    done();
  });
  return db;
}
