export function eventBudget(now = Date.now) {
  const buckets = new Map();
  return (event) => {
    const [capacity, period] =
      event === "signal"
        ? [160, 1000]
        : event === "manageServer"
          ? [10, 60000]
          : [40, 10000];
    const time = now();
    const bucket = buckets.get(event) || { tokens: capacity, time };
    bucket.tokens = Math.min(
      capacity,
      bucket.tokens + ((time - bucket.time) * capacity) / period,
    );
    bucket.time = time;
    buckets.set(event, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens--;
    return true;
  };
}

const pendingEvents = new WeakMap();
export function on(socket, event, handler) {
  socket.on(event, (...args) => {
    const task = (pendingEvents.get(socket) || Promise.resolve())
      .then(() => {
        if (socket.connected || event === "disconnect") return handler(...args);
      })
      .catch(() => {
        const ack = args.at(-1);
        if (typeof ack === "function")
          ack(
            event === "manage"
              ? "İşlem kaydedilemedi."
              : { error: "İşlem kaydedilemedi; tekrar dene." },
          );
      });
    pendingEvents.set(socket, task);
  });
}
