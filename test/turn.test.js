import { test } from "node:test";
import assert from "node:assert/strict";
import { iceProvider } from "../turn.js";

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
