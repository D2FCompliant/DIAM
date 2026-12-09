export function cyberDrafts(storage, actor, missionId) {
  const key = `diam.cyber.drafts.${encodeURIComponent(actor)}.${encodeURIComponent(missionId)}`;

  function read() {
    try {
      const stored = JSON.parse(storage.getItem(key));
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  }

  function write(records) {
    try {
      if (records.length) storage.setItem(key, JSON.stringify(records));
      else storage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  return {
    current(base) { return read().find(draft => draft.base === base); },
    older(base) { return read().filter(draft => draft.base !== base); },
    save(record) {
      return write([record, ...read().filter(draft => draft.base !== record.base)]);
    },
    remove(base) { return write(read().filter(draft => draft.base !== base)); }
  };
}
