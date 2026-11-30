export function memoryBackend(teams = []) {
  let records = structuredClone(teams);
  let migrated = false;
  const bases = new Map();
  const stashes = new Map();
  const write = () => {
    if (backend.fail) throw new Error('Quota exceeded');
    backend.writes++;
  };
  const backend = {
    writes: 0,
    fail: false,
    load: async () => structuredClone(records),
    commit: async ({ put, remove, order, base }) => {
      write();
      const byId = new Map(records.map((record) => [record?.id, record]));
      for (const id of remove) byId.delete(id);
      for (const team of put) byId.set(team.id, structuredClone(team));
      records = order ? order.map((id) => byId.get(id)) : [...byId.values()];
      if (base?.digests) bases.set(base.owner, structuredClone(base.digests));
      else if (base) bases.delete(base.owner);
    },
    base: async (owner) => structuredClone(bases.get(owner) ?? null),
    switchOwner: async (from, to) => {
      write();
      const incoming = stashes.get(to) ?? [];
      stashes.delete(to);
      stashes.set(from, records);
      records = incoming;
      return structuredClone(records);
    },
    migrated: async () => migrated,
    importAll: async (data) => {
      write();
      records = structuredClone(data.teams);
      for (const { owner, digests } of data.bases)
        bases.set(owner, structuredClone(digests));
      for (const { owner, teams } of data.stashes)
        stashes.set(owner, structuredClone(teams));
      migrated = true;
    },
  };
  return backend;
}
