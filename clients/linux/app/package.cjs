const { mkdir, open, unlink } = require('node:fs/promises');
const { createHash, randomUUID, verify } = require('node:crypto');
const path = require('node:path');
async function downloadDeb(release, directory, progress, request = fetch) {
  const asset = release.assets?.['linux-deb'];
  const key = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAq/x5UF82y8pReC4qk/jgdjmtPFYJDAbDDtYMz5Wond0=\n-----END PUBLIC KEY-----\n';
  const identity = `${release.version}\nSesli-Linux.deb\n${asset?.size}\n${asset?.sha256}\n`;
  if (typeof asset?.signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(asset.signature) || !verify(null, Buffer.from(identity), key, Buffer.from(asset.signature, 'base64'))) throw Error('Güncelleme imzası doğrulanamadı.');
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(release.version) ||
      asset?.url !== `https://github.com/Brkcvnt/sesli/releases/download/v${release.version}/Sesli-Linux.deb` ||
      !/^[a-f0-9]{64}$/.test(asset.sha256) || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > 536870912) throw Error('Paket bilgisi doğrulanamadı.');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, `Sesli-${release.version}-${randomUUID()}.deb`);
  let created = false;
  try {
    const response = await request(asset.url, { signal: AbortSignal.timeout(300000) });
    if (!response.ok) throw Error('Paket indirilemedi.');
    const hash = createHash('sha256'), target = await open(file, 'wx', 0o600);
    created = true;
    let total = 0, percent = -1;
    try {
      for await (const chunk of response.body) {
        total += chunk.length;
        if (total > asset.size) throw Error('Paket beklenenden büyük.');
        hash.update(chunk);
        let offset = 0;
        while (offset < chunk.length) offset += (await target.write(chunk, offset, chunk.length - offset)).bytesWritten;
        const next = Math.floor(total * 100 / asset.size);
        if (next !== percent) { percent = next; progress(percent); }
      }
    } finally { await target.close(); }
    if (total !== asset.size || hash.digest('hex') !== asset.sha256) throw Error('İndirilen dosya doğrulanamadı.');
    return file;
  } catch (error) { if (created) await unlink(file).catch(() => {}); throw error; }
}
module.exports = { downloadDeb };
