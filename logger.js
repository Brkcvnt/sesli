// @ts-check
const contexts = new Set([
  "server.request", "server.close", "server.state", "server.updates", "server.config", "server.health", "server.settings", "accounts.origin", "accounts.revoke",
  "friends.friend", "friends.inviteFriend", "friends.answerInvite", "uploads.decode", "uploads.save", "updates.fetch", "turn.fetch",
  ..."register join message friend directMessage inviteFriend joinInvite answerInvite manageServer leaveServer manage selectServer settings profile serverRole userCard moderate serverBans channelSettings editMessage reactMessage voice sharing watching muted signal disconnect".split(" ").map(event => "socket." + event),
]);
const codes = new Set(["23505", "23503", "23514", "40001", "40P01", "53300", "57P01", "SQLITE_BUSY", "SQLITE_CONSTRAINT", "ERR_SQLITE_ERROR", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "ABORT_ERR"]);
/** Raw exception text may contain SQL values, URLs or credentials. Never serialize it.
 * @param {string} context
 * @param {unknown} error
 */
export function logError(context, error) {
  let code = "UNKNOWN";
  try {
    const value = error && typeof error === "object" ? Object.getOwnPropertyDescriptor(error, "code")?.value : undefined;
    if (typeof value === "string" && codes.has(value)) code = value;
  } catch { /* An exception must not break error reporting. */ }
  console.error(JSON.stringify({ time: new Date().toISOString(), level: "error", context: contexts.has(context) ? context : "unknown", code, message: "İşlem başarısız." }));
}
