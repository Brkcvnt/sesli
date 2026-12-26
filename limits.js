import { logError } from "./logger.js";
const events = new Set([
  "register",
  "join",
  "message",
  "friend",
  "directMessage",
  "inviteFriend",
  "joinInvite",
  "answerInvite",
  "manageServer",
  "leaveServer",
  "manage",
  "selectServer",
  "settings",
  "profile",
  "serverRole",
  "userCard",
  "moderate",
  "serverBans",
  "channelSettings",
  "editMessage",
  "reactMessage",
  "voice",
  "sharing",
  "watching",
  "muted",
  "signal",
]);
export function eventBudget(now = Date.now) {
  const buckets = new Map();
  return (event) => {
    if (!events.has(event)) event = "unknown";
    const [capacity, period] =
      event === "signal"
        ? [80, 2000]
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
/** @param {import('socket.io').Socket} socket @param {string} event @param {(...args:any[]) => any} handler */
export function on(socket, event, handler) {
  socket.on(event, (...args) => {
    let pending = pendingEvents.get(socket);
    if (!pending) {
      pending = { task: Promise.resolve(), count: 0 };
      pendingEvents.set(socket, pending);
    }
    const fail = () => {
      const ack = args.at(-1);
      if (typeof ack === "function")
        ack(
          event === "manage"
            ? "İşlem kaydedilemedi."
            : { error: "İşlem kaydedilemedi; tekrar dene." },
        );
    };
    if (pending.count >= 64) return fail();
    pending.count++;
    pending.task = pending.task
      .then(() => {
        if (socket.connected || event === "disconnect") return handler(...args);
      })
      .catch(error => { logError("socket." + event, error); fail(); })
      .finally(() => pending.count--);
  });
}
