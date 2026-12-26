// @ts-check
/** @param {unknown} value @returns {value is import('./contracts.js').SignalData} */
export function validSignal(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 1) return false;
  const data = /** @type {Record<string, any>} */ (value);
  if (data.description) {
    const d = data.description;
    return Object.keys(d).every(k => ["type", "sdp"].includes(k)) && ["offer", "answer"].includes(d.type) && typeof d.sdp === "string" && Buffer.byteLength(d.sdp) <= 32768 && d.sdp.startsWith("v=0");
  }
  const c = data.candidate;
  return !!c && typeof c === "object" && !Array.isArray(c) && Object.keys(c).every(k => ["candidate", "sdpMid", "sdpMLineIndex", "usernameFragment"].includes(k)) && typeof c.candidate === "string" && Buffer.byteLength(c.candidate) <= 2048 && c.candidate.startsWith("candidate:") && (c.sdpMid == null || typeof c.sdpMid === "string" && c.sdpMid.length <= 64) && (c.sdpMLineIndex == null || Number.isInteger(c.sdpMLineIndex) && c.sdpMLineIndex >= 0 && c.sdpMLineIndex < 64) && (c.usernameFragment == null || typeof c.usernameFragment === "string" && c.usernameFragment.length <= 256);
}
