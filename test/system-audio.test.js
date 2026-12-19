import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("sistem sesi stereo sırasını korur, boşlukta sessizdir ve bellek sınırlıdır", () => {
  let Processor;
  runInNewContext(
    readFileSync(
      new URL("../public/system-audio-worklet.js", import.meta.url),
      "utf8",
    ),
    {
      AudioWorkletProcessor: class {
        port = {};
      },
      Float32Array,
      registerProcessor(_name, type) {
        Processor = type;
      },
    },
  );
  const node = new Processor();
  const output = [new Float32Array(4), new Float32Array(4)];
  node.port.onmessage({ data: new Float32Array([0.25, -0.25, 0.5, -0.5]) });
  node.process([], [output]);
  assert.deepEqual([...output[0]], [0.25, 0.5, 0, 0]);
  assert.deepEqual([...output[1]], [-0.25, -0.5, 0, 0]);
  node.port.onmessage({ data: new Float32Array(48000 * 8).fill(0.125) });
  assert.equal(node.available, node.buffer.length);
  node.process([], [output]);
  assert.equal(output[0][0], 0.125);
  assert.equal(node.available, node.buffer.length - 8);
  node.port.onmessage({ data: new Float32Array([1]) });
  assert.equal(node.available, node.buffer.length - 8);
});
