function validServers(value) {
  return Array.isArray(value) && value.length > 0 && value.every((server) => {
    const urls = typeof server?.urls === "string" ? [server.urls] : server?.urls;
    return Array.isArray(urls) && urls.length > 0 && urls.every((url) => typeof url === "string" && /^(stun|stuns|turn|turns):/.test(url));
  });
}

export function iceProvider(env = process.env, request = fetch) {
  const fixed = env.ICE_SERVERS ? JSON.parse(env.ICE_SERVERS) : [{ urls: "stun:stun.l.google.com:19302" }];
  if (!validServers(fixed)) throw Error("ICE_SERVERS geçerli bir ICE sunucu listesi olmalı.");
  const key = env.TURN_KEY_ID;
  const secret = env.TURN_KEY_API_TOKEN;
  if (!!key !== !!secret || key && !/^[a-zA-Z0-9_-]{1,64}$/.test(key)) throw Error("TURN_KEY_ID ve TURN_KEY_API_TOKEN birlikte tanımlanmalı.");
  const cache = new Map();
  return async (name) => {
    if (!key) return fixed;
    const existing = cache.get(name);
    if (existing?.until > Date.now()) return existing.promise;
    if (cache.size >= 500) cache.delete(cache.keys().next().value);
    const entry = { until: Date.now() + 5 * 60000 };
    entry.promise = (async () => {
      const response = await request(`https://rtc.live.cloudflare.com/v1/turn/keys/${key}/credentials/generate-ice-servers`, {
        method: "POST", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: 86400 }), signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error("TURN kimlik bilgileri alınamadı.");
      const result = await response.json();
      if (!validServers(result.iceServers)) throw Error("TURN hizmeti geçersiz yanıt verdi.");
      return result.iceServers;
    })().catch((error) => { if (cache.get(name) === entry) cache.delete(name); throw error; });
    cache.set(name, entry);
    return entry.promise;
  };
}
