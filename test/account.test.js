import { test } from "node:test";
import assert from "node:assert/strict";
import { TOTP, Secret } from "otpauth";
import { createApp } from "../server.js";
test("2FA, çıkış ve hesap silme", async (t) => {
  const { server, io } = await createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => io.close());
  let cookie = "";
  async function call(action, code = "", status = 200) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/account/" + action,
      {
        method: "POST",
        headers: {
          Origin: `http://127.0.0.1:${server.address().port}`,
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "Deneme",
          password: "123456",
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
  const logins = await Promise.all(
    [1, 2].map(() =>
      fetch(`http://127.0.0.1:${server.address().port}/api/account/login`, {
        method: "POST",
        headers: {
          Origin: `http://127.0.0.1:${server.address().port}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "Deneme",
          password: "123456",
          code: otp.generate(),
        }),
      }),
    ),
  );
  assert.deepEqual(
    logins.map((response) => response.status).sort(),
    [200, 400],
  );
  cookie = logins
    .find((response) => response.status === 200)
    .headers.get("set-cookie")
    .split(";")[0];
  Date.now.mock.mockImplementation(() => original + 120000);
  await call("delete", otp.generate());
  assert.deepEqual(await call("me"), {});
});

test("kısa parola, parola değiştirme ve kaldırılan kurtarma işlemi", async (t) => {
  const { server, io } = await createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => io.close());
  let cookie = "";
  async function call(action, password, status = 200, next) {
    const res = await fetch(
      `http://127.0.0.1:${server.address().port}/api/account/${action}`,
      {
        method: "POST",
        headers: {
          Origin: `http://127.0.0.1:${server.address().port}`,
          cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "KisaParola", password, next }),
      },
    );
    assert.equal(res.status, status);
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    return res.json();
  }
  await call("signup", "", 400);
  await call("signup", "x".repeat(129), 400);
  assert.deepEqual(await call("signup", "abcdef"), { name: "KisaParola" });
  await call("password", "abcdef", 400, "");
  await call("password", "abcdef", 200, "ghijkl");
  await call("logout", "ghijkl");
  await call("reset", "c", 400);
  await call("login", "abcdef", 400);
  assert.deepEqual(await call("login", "ghijkl"), { name: "KisaParola" });
});
