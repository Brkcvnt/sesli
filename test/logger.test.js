import { test } from "node:test";
import assert from "node:assert/strict";
import { logError } from "../logger.js";

test("JSON hata logları hata metnini, sırları ve kullanıcı verilerini sızdırmaz", t => {
  const lines = [];
  t.mock.method(console, "error", value => lines.push(value));
  const secret = "password-cookie-session-totp-api-key-message-private";
  const error = Object.assign(Error(secret + "\nsecond line"), { code: "23505", password: secret, cookie: secret, cause: { token: secret } });
  logError("socket.profile", error);
  logError(secret, { code: secret, toJSON() { throw Error("must not serialize"); } });
  logError("turn.fetch", { get code() { throw Error(secret); } });
  logError("uploads.decode", secret);
  for (const line of lines) {
    assert.equal(line.includes(secret), false);
    assert.equal(line.includes("\n"), false);
    const value = JSON.parse(line);
    assert.deepEqual(Object.keys(value), ["time", "level", "context", "code", "message"]);
    assert.ok(Number.isFinite(Date.parse(value.time)));
    assert.equal(value.level, "error");
  }
  assert.equal(JSON.parse(lines[0]).code, "23505");
  assert.equal(JSON.parse(lines[1]).context, "unknown");
});
