// Old clients do not send watching events: keep their streams enabled.
export function sharePolicy(peers, track, settings, failed) {
  const queues = new WeakMap();
  return function refresh() {
    const active = track();
    if (active) active.enabled = [...peers.values()].some(peer => peer.remoteWatching !== false);
    for (const peer of peers.values()) {
      const sender = peer.sender;
      if (!sender) continue;
      const previous = queues.get(sender) || Promise.resolve();
      const next = previous.then(async () => {
        if (!sender.track || peer.pc.signalingState === "closed") return;
        const params = sender.getParameters();
        // A negotiated sender has encodings; retry on its next connection event if not negotiated yet.
        if (!params.encodings?.length) return;
        const { height, fps } = settings();
        for (const encoding of params.encodings) Object.assign(encoding, { active: peer.remoteWatching !== false, maxBitrate: height >= 1080 ? 6000000 : 1800000, maxFramerate: fps });
        await sender.setParameters(params);
      }).catch(failed);
      queues.set(sender, next);
    }
  };
}
