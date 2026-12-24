import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

test("giriş ve çıkış sesleri bir kez yüklenir ve düşük seviyede çalınır", async () => {
  const previous = { fetch: globalThis.fetch, AudioContext: globalThis.AudioContext };
  const requested = [], played = [], gains = [];
  globalThis.fetch = async url => {
    requested.push(url);
    const bytes = readFileSync(new URL("../public" + url, import.meta.url));
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
    return { ok: true, arrayBuffer: async () => bytes };
  };
  globalThis.AudioContext = class {
    destination = {};
    async resume() {}
    async decodeAudioData(bytes) { return bytes; }
    createBufferSource() { return { connect: node => node, disconnect() {}, start() { played.push(this.buffer); this.onended(); } }; }
    createGain() { const gain = { value: 0 }; gains.push(gain); return { gain, connect() {}, disconnect() {} }; }
  };
  try {
    const { voiceCue } = await import("../public/voice-cue.js");
    voiceCue(true); voiceCue(false); voiceCue(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(requested, ["/sounds/voice-join.wav", "/sounds/voice-leave.wav"]);
    assert.equal(played.length, 3);
    assert.ok(gains.every(gain => gain.value === .18));
    assert.equal(new Set(played.map(bytes => createHash("sha256").update(bytes).digest("hex"))).size, 2);
  } finally { Object.assign(globalThis, previous); }
});
