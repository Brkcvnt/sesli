import { test } from "node:test";
import assert from "node:assert/strict";
import { TOTP, Secret } from "otpauth";
import { createApp } from "../server.js";
test("2FA, çıkış ve hesap silme", async (t) => {
  const { server, io } = createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => io.close());
  let cookie = "";
  async function call(action, code = "", status = 200) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/account/" + action,
      {
        method: "POST",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Deneme",
          password: "test-password-123",
          code,
        }),
      },
    );
    assert.equal(res.status, status);
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    return res.json();
  }
  await call("signup");
  const { secret } = await call("setup");
  const otp = new TOTP({ secret: Secret.fromBase32(secret) });
  await call("enable", otp.generate());
  await call("logout");
  await call("login", "", 400);
  const original = Date.now();
  t.mock.method(Date, "now", () => original + 60000);
  await call("login", otp.generate());
  Date.now.mock.mockImplementation(() => original + 120000);
  await call("delete", otp.generate());
  assert.deepEqual(await call("me"), {});
});
