import { test } from "node:test";
import assert from "node:assert/strict";
import { voice } from "../voice.js";
const flush = () => new Promise(resolve => setImmediate(resolve));

test("SDP çift bütçesi gönderenleri ayırır; yetki önce ve bellek sınırı korunur", async t => {
  let now = 10000, connected;
  t.mock.method(Date, "now", () => now);
  const relayed = [], users = new Map();
  const io = { on: (_event, handler) => { connected = handler; }, to: id => ({ emit: (event, data) => relayed.push({ id, event, data }) }) };
  voice({ io, users, rooms: [] });
  function socket(id) {
    const handlers = {};
    const socket = { id, connected: true, on: (event, handler) => { handlers[event] = handler; } };
    users.set(id, { id, server: "one", voiceRoom: "room", voice: true }); connected(socket);
    return async to => { handlers.signal({ to, data: { description: { type: "offer", sdp: "v=0\r\n" } } }); await flush(); };
  }
  const a = socket("a"), c = socket("c"); socket("b");
  users.get("a").voiceRoom = "other"; await a("b"); assert.equal(relayed.length, 0);
  users.get("a").voiceRoom = "room"; await a("b"); await c("b");
  assert.deepEqual(relayed.map(item => item.data.from), ["a", "c"]);
  await a("b"); assert.equal(relayed.length, 2);
  now += 500; await a("b"); assert.equal(relayed.length, 3);
  users.get("b").serverDeafened = true; now += 500; await a("b"); assert.equal(relayed.length, 3);
  users.get("b").serverDeafened = false;
  for (let i = 0; i < 65; i++) { socket("peer" + i); await a("peer" + i); }
  const before = relayed.length; await a("b"); assert.equal(relayed.length, before + 1);
});
