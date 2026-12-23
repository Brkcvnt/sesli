import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import update from "../clients/linux/app/package.cjs";

test("Linux paketi indirildikten sonra hash ve boyut doğrulanır; hatalı dosya bırakılmaz", async () => {
  const directory = await mkdtemp(join(tmpdir(), "sesli-update-test-"));
  const bytes = Buffer.from([1, 2, 3]);
  const asset = { url: "https://github.com/Brkcvnt/sesli/releases/download/v0.4.1/Sesli-Linux.deb", size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  const release = { version: "0.4.1", assets: { "linux-deb": asset } };
  let requests = 0;
  const request = async (_url, options) => { requests++; assert.ok(options.signal); return new Response(bytes); };
  try {
    const file = await update.downloadDeb(release, directory, () => {}, request);
    assert.deepEqual(await readFile(file), bytes); await unlink(file);
    for (const invalid of [{ ...asset, sha256: "a".repeat(64) }, { ...asset, size: 2 }, { ...asset, size: 4 }]) {
      await assert.rejects(update.downloadDeb({ ...release, assets: { "linux-deb": invalid } }, directory, () => {}, request));
      assert.deepEqual(await readdir(directory), []);
    }
    const before = requests;
    await assert.rejects(update.downloadDeb({ ...release, assets: { "linux-deb": { ...asset, url: "https://example.com/payload.deb" } } }, directory, () => {}, request));
    assert.equal(requests, before);
  } finally { for (const file of await readdir(directory)) await unlink(join(directory, file)); await rmdir(directory); }
});
