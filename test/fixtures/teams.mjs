import assert from 'node:assert/strict';
import { createTeamStore } from '../../src/lib/team-store.ts';
import { newSavedTeam } from '../../src/lib/workbench.ts';
import { memoryBackend } from './memory-backend.mjs';

export const member = (pokemon) => ({
  pokemon,
  item: 'Item',
  ability: 'Ability',
  nature: 'Adamant',
  spread: '32 HP',
  moves: ['Protect', 'Fake Out'],
});
export const team = (id) => ({
  ...newSavedTeam({
    id,
    name: id,
    regulation: 'M-B',
    publishedAt: '2026-09-01',
    paste: null,
    pasteUrl: 'https://pokepast.es/0000000000000000',
    members: Array.from({ length: 6 }, (_, i) => member(`Pokemon${i}`)),
    reports: [],
  }),
  id,
});
export const ids = (list) => list.map((entry) => entry.id);

export const species = [
  'Weavile',
  'Rotom-Wash',
  'Amoonguss',
  'Incineroar',
  'Landorus-Therian',
  'Flutter Mane',
];
export const catalogTeam = (id, name = id, roster = species) => ({
  id,
  name,
  sheetIds: [],
  creator: '',
  regulation: 'M-C',
  publishedAt: '',
  pasteUrl: '',
  replicaCode: null,
  replicaStatus: '',
  reports: [],
  paste: null,
  pasteNotes: null,
  members: roster.map((pokemon) => ({
    pokemon,
    item: null,
    ability: null,
    moves: [],
    nature: null,
    spread: null,
  })),
});
export const snapshot = (id, name = id, roster = species) => ({
  ...newSavedTeam(catalogTeam(id, name, roster)),
  id,
});
export const storage = async (teams = []) => {
  const backend = memoryBackend(teams);
  const store = createTeamStore(backend);
  await store.load();
  backend.writes = 0;
  return Object.assign(store, { backend });
};
export const mark = (s) => ({
  teams: structuredClone(s.teams()),
  writes: s.backend.writes,
});
export const assertUnchanged = (s, before) => {
  assert.deepEqual(s.teams(), before.teams);
  assert.equal(s.backend.writes, before.writes);
};
