import { test } from "node:test";
import assert from "node:assert/strict";
import { iceProvider } from "../turn.js";

test("Turnix anahtarı gizli kalır, kısa ömürlü kimlik ve hatalar doğrulanır", async () => {
  const ice = [{ urls: "turns:eu.turnix.io:443", username: "temp", credential: "temp" }];
  let calls = 0;
  const provider = iceProvider({ TURNIX_API_TOKEN: "server-only" }, async (url, options) => {
    calls++;
    assert.equal(url, "https://turnix.io/api/v1/credentials/ice");
    assert.equal(options.method, "POST");
    assert.equal(options.headers.Authorization, "Bearer server-only");
    assert.deepEqual(JSON.parse(options.body), { ttl: 3600 });
    return { ok: true, json: async () => ({ iceServers: ice, expiresAt: new Date(Date.now() + 3600000).toISOString() }) };
  });
  assert.deepEqual(await Promise.all([provider("Burak"), provider("Burak")]), [ice, ice]);
  assert.equal(calls, 1);
  for (const result of [
    { iceServers: ice, expiresAt: "invalid" },
    { iceServers: ice, expiresAt: new Date(0).toISOString() },
    { iceServers: [{ urls: "stun:example.com" }], expiresAt: new Date(Date.now()+3600000).toISOString() },
  ]) await assert.rejects(iceProvider({ TURNIX_API_TOKEN: "server-only" }, async () => ({ ok: true, json: async () => result }))("Burak"));
  let failed = 0;
  const retry = iceProvider({ TURNIX_API_TOKEN: "server-only" }, async () => { failed++; return { ok: false }; });
  await assert.rejects(retry("Burak"));
  await assert.rejects(retry("Burak"));
  assert.equal(failed, 2);
});

test("TURN anahtarı sunucuda kalır; istekler hesap bazında birleştirilir", async () => {
  let calls = 0;
  const ice = [
    {
      urls: "turns:relay.metered.ca:443",
      username: "temporary",
      credential: "temporary-password",
    },
  ];
  const provider = iceProvider(
    {
      METERED_TURN_HOST: "sesli.metered.live",
      METERED_TURN_API_KEY: "private-key",
    },
    async (url, options) => {
      calls++;
      assert.equal(new URL(url).hostname, "sesli.metered.live");
      assert.equal(new URL(url).searchParams.get("apiKey"), "private-key");
      assert.ok(options.signal);
      return { ok: true, json: async () => ice };
    },
  );
  assert.deepEqual(await Promise.all([provider("Burak"), provider("Burak")]), [
    ice,
    ice,
  ]);
  assert.equal(calls, 1);
  assert.equal(
    JSON.stringify(await provider("Mert")).includes("private-key"),
    false,
  );
  assert.equal(calls, 2);
  assert.throws(() =>
    iceProvider({ ICE_SERVERS: '[{"urls":"https://example.com"}]' }),
  );
  await assert.rejects(
    iceProvider(
      {
        METERED_TURN_HOST: "sesli.metered.live",
        METERED_TURN_API_KEY: "private",
      },
      async () => ({ ok: false }),
    )("Burak"),
  );
  assert.throws(() =>
    iceProvider({
      METERED_TURN_HOST: "localhost",
      METERED_TURN_API_KEY: "private",
    }),
  );
  assert.throws(() => iceProvider({ METERED_TURN_HOST: "sesli.metered.live" }));
  await assert.rejects(
    iceProvider(
      {
        METERED_TURN_HOST: "sesli.metered.live",
        METERED_TURN_API_KEY: "private",
      },
      async () => ({
        ok: true,
        json: async () => [{ urls: "stun:example.com" }],
      }),
    )("Burak"),
  );
});
