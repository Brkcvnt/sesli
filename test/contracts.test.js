import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validSignal } from "../signaling.js";
import { verifyPackage } from "../signatures.js";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const fixture = JSON.parse(read("contracts/fixtures.json"));
const assetFields = ["url", "sha256", "size"];
function updateContract(value) {
  assert.equal(typeof value.version, "string"); assert.match(value.version, /^\d+\.\d+\.\d+$/);
  assert.ok(value.assets && typeof value.assets === "object");
  for (const asset of Object.values(value.assets)) {
    assert.equal(typeof asset.url, "string"); assert.match(asset.sha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isSafeInteger(asset.size) && asset.size > 0);
    if (asset.signature !== undefined) assert.match(asset.signature, /^[A-Za-z0-9+/]{86}==$/);
  }
}

test("ortak güncelleme/signal/mesaj fikstürü ve native alan adları korunur", () => {
  updateContract(fixture.updates);
  const renamed = structuredClone(fixture.updates); renamed.assets.android.hash = renamed.assets.android.sha256; delete renamed.assets.android.sha256;
  assert.throws(() => updateContract(renamed));
  assert.ok(validSignal(fixture.signal.data)); assert.ok(validSignal(fixture.candidate));
  assert.equal(validSignal({ description: { type: "offer", session: fixture.signal.data.description.sdp } }), false);
  for (const field of ["id", "name", "author", "room", "body"]) assert.equal(typeof fixture.message[field], "string");
  assert.ok(Number.isSafeInteger(fixture.message.time)); assert.equal(fixture.message.author, fixture.message.name);
  const windows = read("clients/windows/Updates.cs"), android = read("clients/android/src/main/java/io/github/brkcvnt/sesli/Updater.java");
  // These wrappers consume the web protocol; media/message signaling stays in the shared web client.
  for (const field of ["version", "assets", ...assetFields]) {
    assert.ok(windows.includes(`GetProperty("${field}")`), "Windows: " + field);
    assert.match(android, new RegExp(`get(?:String|Long|JSONObject)\\("${field}"\\)`), "Android: " + field);
  }
  const web = read("public/updates.js");
  assert.ok(web.includes("value.version") && web.includes("value.assets"));
  const linux = read("clients/linux/app/package.cjs");
  for (const field of assetFields) assert.match(linux, new RegExp(`asset\\??\\.${field}\\b`), "Linux: " + field);
  assert.ok(verifyPackage(fixture.updates.version, "Sesli-Kurulum.exe", fixture.updates.assets["windows-x64"]));
  assert.ok(verifyPackage(fixture.updates.version, "Sesli-Linux.deb", fixture.updates.assets["linux-deb"]));
});
