export function eventBudget(now = Date.now) {
  const buckets = new Map();
  return (event) => {
    const [capacity, period] = event === "signal" ? [160, 1000] : event === "manageServer" ? [10, 60000] : [40, 10000];
    const time = now();
    const bucket = buckets.get(event) || { tokens: capacity, time };
    bucket.tokens = Math.min(capacity, bucket.tokens + (time - bucket.time) * capacity / period);
    bucket.time = time;
    buckets.set(event, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens--;
    return true;
  };
}
