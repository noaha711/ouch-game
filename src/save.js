// Shared persistence for the small player saves.
//
// The character save is deliberately split: the wallet owns the balance and
// what has been unlocked, the roster owns which flyer is equipped. They use
// separate keys so a future change to either side cannot take the other with
// it, and neither touches challenge progress or settings.
//
// Two safety rules apply to every slot:
//   * each successful write is mirrored to `<key>.bak`, so a damaged primary
//     can be recovered instead of silently starting the player over;
//   * each record carries a version. A record without one is the original
//     unversioned save and is read as version 1, so existing progress survives
//     the change and is upgraded in place on the next write.
export const SAVE_VERSION = 1;

function parse(raw) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch (e) {
    return null;
  }
}

export function createSaveSlot({ key, store = null, version = SAVE_VERSION } = {}) {
  const backupKey = `${key}.bak`;

  function get(k) {
    if (!store) return null;
    try {
      return store.get(k);
    } catch (e) {
      return null;
    }
  }

  function put(k, value) {
    if (!store) return false;
    try {
      store.set(k, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** The newest readable record, recovering from the backup if it has to. */
  function read() {
    if (!store) return null;
    const primary = parse(get(key));
    if (primary) return primary;
    const backup = parse(get(backupKey));
    if (!backup) return null;
    // Put the recovered copy back in the primary slot so the next save has a
    // healthy base even if the player never changes anything else.
    put(key, JSON.stringify(backup));
    return backup;
  }

  /**
   * Write the slot, then mirror the exact record into the backup. If the
   * primary write fails, both the old primary and its backup are still there.
   */
  function write(value) {
    if (!store) return false;
    const json = JSON.stringify({ ...value, v: version });
    if (!put(key, json)) return false;
    put(backupKey, json);
    return true;
  }

  return { key, backupKey, read, write };
}

/** The version of a loaded record; missing means the original save. */
export function saveVersion(record) {
  return record && Number.isFinite(record.v) ? record.v : 1;
}
