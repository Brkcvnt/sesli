import { test } from "node:test";
import assert from "node:assert/strict";
import { validSignal } from "../signaling.js";
test("signal yalnızca sınırlı SDP ve ICE kabul eder", () => {
  assert.ok(validSignal({ description: { type: "offer", sdp: "v=0\r\n" } }));
  assert.ok(validSignal({ candidate: { candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0, usernameFragment: null } }));
  for (const value of [null, [], {}, { junk: "x" }, { description: { type: "offer", sdp: "v=0" + "x".repeat(32768) } }, { candidate: { candidate: "candidate:" + "x".repeat(2048) } }, { candidate: { candidate: "candidate:1", extra: true } }, { description: { type: "answer", sdp: "v=0" }, extra: true }]) assert.equal(validSignal(value), false);
});
