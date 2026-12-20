function validServers(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((server) => {
      const urls =
        typeof server?.urls === "string" ? [server.urls] : server?.urls;
      return (
        Array.isArray(urls) &&
        urls.length > 0 &&
        urls.every(
          (url) =>
            typeof url === "string" && /^(stun|stuns|turn|turns):/.test(url),
        )
      );
    })
  );
}

export function iceProvider(env = process.env, request = fetch) {
  const fixed = env.ICE_SERVERS
    ? JSON.parse(env.ICE_SERVERS)
    : [{ urls: "stun:stun.l.google.com:19302" }];
  if (!validServers(fixed))
    throw Error("ICE_SERVERS geçerli bir ICE sunucu listesi olmalı.");
  const host = env.METERED_TURN_HOST;
  const secret = env.METERED_TURN_API_KEY;
  if (
    !!host !== !!secret ||
    (host &&
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.metered\.live$/i.test(host))
  )
    throw Error(
      "METERED_TURN_HOST ve METERED_TURN_API_KEY birlikte tanımlanmalı; adres uygulama.metered.live biçiminde olmalı.",
    );
  const cache = new Map();
  return async (name) => {
    if (!host) return fixed;
    const existing = cache.get(name);
    if (existing?.until > Date.now()) return existing.promise;
    if (cache.size >= 500) cache.delete(cache.keys().next().value);
    const entry = { until: Date.now() + 5 * 60000 };
    entry.promise = (async () => {
      const response = await request(
        `https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(secret)}`,
        {
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!response.ok) throw Error("TURN kimlik bilgileri alınamadı.");
      const result = await response.json();
      if (
        !validServers(result) ||
        !result.some((server) =>
          [server.urls].flat().some((url) => /^turns?:/.test(url)),
        )
      )
        throw Error("TURN hizmeti geçersiz yanıt verdi.");
      return result;
    })().catch((error) => {
      if (cache.get(name) === entry) cache.delete(name);
      throw error;
    });
    cache.set(name, entry);
    return entry.promise;
  };
}
