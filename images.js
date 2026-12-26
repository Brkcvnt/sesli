// @ts-check
import { logError } from "./logger.js";
import sharp from "sharp";
sharp.concurrency(1);
sharp.cache({ memory: 16, files: 0, items: 16 });
let decoding = 0;
/** @param {Buffer} bytes @param {string} mime @param {boolean} [avatar] */
export async function cleanImage(bytes, mime, avatar = false) {
  if (decoding >= 2) throw Object.assign(Error("Görsel işleme meşgul."), { status: 503 });
  decoding++;
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning" }).rotate().resize({ width: avatar ? 128 : 2048, height: avatar ? 128 : 2048, fit: avatar ? "cover" : "inside", withoutEnlargement: !avatar });
    const result = await (mime === "image/webp" ? image.webp({ quality: 85 }) : mime === "image/png" ? image.png() : image.jpeg({ quality: 85 })).toBuffer();
    if (result.length > 2 * 1024 * 1024) throw Error("Görsel çok büyük.");
    return result;
  } catch (error) { logError("uploads.decode", error); throw error; } finally { decoding--; }
}
/** @param {unknown} value */
export async function cleanAvatar(value) {
  if (value === "") return "";
  if (typeof value !== "string" || value.length > 64000) throw Error("Invalid avatar");
  const match = /^data:(image\/(?:png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw Error("Invalid avatar");
  const bytes = Buffer.from(match[2], "base64");
  const valid = match[1] === "image/png" ? bytes.subarray(0,8).toString("hex") === "89504e470d0a1a0a" : bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
  if (!valid) throw Error("Invalid avatar");
  const result = await cleanImage(bytes, match[1], true);
  if (result.length > 45000) throw Error("Invalid avatar");
  return `data:${match[1]};base64,${result.toString("base64")}`;
}
