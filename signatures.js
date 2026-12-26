import { verify } from "node:crypto";
export const updatePublicKey = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAq/x5UF82y8pReC4qk/jgdjmtPFYJDAbDDtYMz5Wond0=\n-----END PUBLIC KEY-----\n";
export const packageIdentity = (version, file, asset) => `${version}\n${file}\n${asset.size}\n${asset.sha256}\n`;
export function verifyPackage(version, file, asset) {
  try {
    return typeof asset.signature === "string" && /^[A-Za-z0-9+/]{86}==$/.test(asset.signature) && verify(null, Buffer.from(packageIdentity(version, file, asset)), updatePublicKey, Buffer.from(asset.signature, "base64"));
  } catch { return false; }
}
