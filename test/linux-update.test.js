import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import update from "../clients/linux/app/package.cjs";

test("Linux paketi indirildikten sonra hash ve boyut doğrulanır; hatalı dosya bırakılmaz", async () => {
  const directory = await mkdtemp(join(tmpdir(), "sesli-update-test-"));
  const bytes = Buffer.from([1, 2, 3]);
  const release = JSON.parse(await readFile(new URL("../contracts/fixtures.json", import.meta.url), "utf8")).updates;
  const asset = release.assets["linux-deb"];
  let requests = 0;
  const request = async (_url, options) => { requests++; assert.ok(options.signal); return new Response(bytes); };
  try {
    const file = await update.downloadDeb(release, directory, () => {}, request);
    assert.deepEqual(await readFile(file), bytes); await unlink(file);
    await assert.rejects(update.downloadDeb(release, directory, () => {}, async () => new Response(Buffer.from([9,9,9]))));
    assert.deepEqual(await readdir(directory), []);
    for (const invalid of [{ ...asset, sha256: "a".repeat(64) }, { ...asset, size: 2 }, { ...asset, size: 4 }]) {
      await assert.rejects(update.downloadDeb({ ...release, assets: { "linux-deb": invalid } }, directory, () => {}, request));
      assert.deepEqual(await readdir(directory), []);
    }
    const before = requests;
    await assert.rejects(update.downloadDeb({ ...release, assets: { "linux-deb": { ...asset, url: "https://example.com/payload.deb" } } }, directory, () => {}, request));
    assert.equal(requests, before);
  } finally { for (const file of await readdir(directory)) await unlink(join(directory, file)); await rmdir(directory); }
});
