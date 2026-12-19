import { test } from "node:test";
import assert from "node:assert/strict";
import { iceProvider } from "../turn.js";

test("TURN anahtarı sunucuda kalır; istekler hesap bazında birleştirilir", async () => {
  let calls = 0;
  const ice = [
    {
      urls: "turns:turn.cloudflare.com:443",
      username: "temporary",
      credential: "temporary-password",
    },
  ];
  const provider = iceProvider(
    { TURN_KEY_ID: "key-id", TURN_KEY_API_TOKEN: "private-key" },
    async (url, options) => {
      calls++;
      assert.equal(options.headers.Authorization, "Bearer private-key");
      assert.match(url, /credentials\/generate-ice-servers$/);
      return { ok: true, json: async () => ({ iceServers: ice }) };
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
      { TURN_KEY_ID: "key", TURN_KEY_API_TOKEN: "private" },
      async () => ({ ok: false }),
    )("Burak"),
  );
});
