import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyPackage } from "../signatures.js";
const asset = { size: 3, sha256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81", signature: "zYFkPg/p7AtUdoN6L/ibJ1ZuWSENW+FDl4Obs457i16Bi5plVo/Z6WKUPzokuut3xFifMpL7S/zp2An+Jt39BA==" };
test("sabit Ed25519 anahtarı sürüm, dosya, boyut ve özeti imzaya bağlar", () => {
  assert.ok(verifyPackage("0.4.1", "Sesli-Kurulum.exe", asset));
  assert.equal(verifyPackage("0.4.2", "Sesli-Kurulum.exe", asset), false);
  assert.equal(verifyPackage("0.4.1", "Sesli-Kurulum-ARM64.exe", asset), false);
  for (const changed of [{ size: 4 }, { sha256: "a".repeat(64) }, { signature: "A".repeat(86)+"==" }, { signature: undefined }]) assert.equal(verifyPackage("0.4.1", "Sesli-Kurulum.exe", { ...asset, ...changed }), false);
});
