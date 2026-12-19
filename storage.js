import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";

export function openDatabase(file) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const database = new DatabaseSync(file, { enableForeignKeyConstraints: true });
  database.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;");
  const statements = new Map();
  return {
    prepare(sql) {
      if (!statements.has(sql)) statements.set(sql, database.prepare(sql));
      return statements.get(sql);
    },
    exec(sql) { database.exec(sql); },
    close() { statements.clear(); database.close(); },
  };
}

export function secretVault(file) {
  let key;
  if (process.env.SESLI_MASTER_KEY) key = Buffer.from(process.env.SESLI_MASTER_KEY, "base64");
  else if (file === ":memory:") key = randomBytes(32);
  else {
    const path = join(dirname(file), "sesli.key");
    try { key = readFileSync(path); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      key = randomBytes(32);
      writeFileSync(path, key, { mode: 0o600, flag: "wx" });
    }
  }
  if (key.length !== 32) throw Error("SESLI_MASTER_KEY base64 biçiminde 32 bayt olmalı.");
  return {
    seal(text) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return ["v1", nonce.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(":");
    },
    open(text) {
      const [version, nonce, tag, encrypted] = text.split(":");
      if (version !== "v1") throw Error("Geçersiz 2FA anahtar biçimi.");
      const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(nonce, "base64"));
      cipher.setAuthTag(Buffer.from(tag, "base64"));
      return Buffer.concat([cipher.update(Buffer.from(encrypted, "base64")), cipher.final()]).toString("utf8");
    },
  };
}
