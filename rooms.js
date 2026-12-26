// @ts-check
/** Serialize room writers and publish the database snapshot only after COMMIT.
 * @param {import('./contracts.js').Database} db
 * @param {import('./contracts.js').Room[]} rooms
 */
export function roomChanges(db, rooms) {
  // shortcut: one process owns room writes; add invalidation before running multiple app instances.
  let pending = Promise.resolve();
  /** @template T @param {() => Promise<T>} work */
  return function changeRooms(work) {
    const result = pending.then(async () => {
      const committed = await db.transaction(async () => ({ result: await work(), rows: await db.prepare("SELECT * FROM rooms").all() }));
      const existing = new Map(rooms.map(room => [room.id, room]));
      const next = new Map(committed.rows.map(row => [row.id, row]));
      const ids = new Set([...existing.keys(), ...next.keys()]);
      rooms.splice(0, rooms.length, ...[...ids].filter(id => next.has(id)).map(id => Object.assign(existing.get(id) || {}, next.get(id))));
      return committed.result;
    });
    pending = result.then(() => undefined, () => undefined);
    return result;
  };
}
