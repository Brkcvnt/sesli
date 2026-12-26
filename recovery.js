// @ts-check
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
/** @param {string} salt @param {string} code */
const hash = (salt, code) => createHash("sha256").update(salt + code).digest();
export function recoveryCodes() {
  return Array.from({ length: 8 }, () => {
    const code = randomBytes(10).toString("hex").replace(/(.{5})(?=.)/g, "$1-");
    const salt = randomBytes(16).toString("hex");
    return { code, salt, hash: hash(salt, code).toString("hex") };
  });
}
/** @param {import("./contracts.js").Database} db @param {string} name @param {string} secret @param {string} code */
export async function consumeRecovery(db, name, secret, code) {
  code = code.trim().toLowerCase();
  if (!/^[a-f0-9]{5}(?:-[a-f0-9]{5}){3}$/.test(code)) return false;
  const rows = await db.prepare("SELECT salt,hash FROM recovery_codes WHERE name=?").all(name);
  const row = rows.find(row => timingSafeEqual(hash(row.salt, code), Buffer.from(row.hash, "hex")));
  return !!row && !!(await db.prepare("DELETE FROM recovery_codes WHERE name=? AND hash=? AND EXISTS(SELECT 1 FROM accounts WHERE name=? AND secret=?)").run(name, row.hash, name, secret)).changes;
}
