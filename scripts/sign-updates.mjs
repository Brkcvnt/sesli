import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash, sign } from "node:crypto";
import { packageIdentity, verifyPackage } from "../signatures.js";
const version = JSON.parse(readFileSync("package.json")).version;
const signatures = {};
if (!process.env.UPDATE_SIGNING_KEY) throw Error("Kalıcı güncelleme imza anahtarı gerekli.");
for (const file of readdirSync("release").filter(file => /\.(exe|deb|flatpak|apk)$/.test(file))) {
  const bytes = readFileSync("release/" + file), asset = { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  asset.signature = sign(null, Buffer.from(packageIdentity(version, file, asset)), process.env.UPDATE_SIGNING_KEY).toString("base64");
  if (!verifyPackage(version, file, asset)) throw Error("İmza anahtarı istemcinin sabit anahtarıyla eşleşmiyor.");
  signatures[file] = asset.signature;
}
writeFileSync("release/update-signatures.json", JSON.stringify({ version, signatures }));
