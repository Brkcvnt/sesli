import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("yeni bağlantı için TURN ayarları beş dakika sonra tekrar alınır", async () => {
  const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  // Uygulamanın giriş/Socket.IO yan etkilerinden bağımsız olarak gerçek önbelleği çalıştır.
  const start = source.indexOf("let config;"), end = source.indexOf("getConfig().catch");
  assert.ok(start >= 0 && end > start);
  let now = 0, requests = 0;
  const getConfig = runInNewContext(source.slice(start, end) + "\ngetConfig", {
    Date: { now: () => now },
    $: () => ({}),
    fetch: async () => ({ ok: true, json: async () => ({ version: "test", iceServers: [++requests] }) }),
  });
  const first = await getConfig();
  assert.equal(await getConfig(), first);
  assert.equal(requests, 1);
  now += 5 * 60000;
  assert.notEqual(await getConfig(), first);
  assert.equal(requests, 2);
});
