import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { stageTeamsInTransaction } from '../src/lib/team-cloud.ts';
import { digestTeams } from '../src/lib/team-digest.ts';
import { parseSavedTeams } from '../src/lib/workbench.ts';
import { mergeSavedTeams, TEAM_WRITE_LIMIT } from '../src/lib/team-sync.ts';
import { emulator, skip } from './fixtures/emulator.mjs';

const { as, admin } = emulator('team-');

const team = (id, name = id) => {
  const members = Array.from({ length: 6 }, (_, i) => ({
    pokemon: `Pokemon${i}`,
    item: 'Item',
    ability: null,
    moves: ['Protect'],
    nature: null,
    spread: null,
    set: `Pokemon${i} @ Item\n- Protect`,
  }));
  return parseSavedTeams([
    {
      id,
      name,
      original: {
        id,
        name: id,
        regulation: 'M-C',
        pasteUrl: '',
        paste: null,
        members,
      },
      members,
      changeSlot: null,
      sources: [],
    },
  ])[0];
};

const sync = async (uid, state, { lost = false } = {}) => {
  const db = as(uid);
  const reads = [];
  const recoveryIds = new Map();
  const { base, local } = state;
  const committed = await runTransaction(db, async (transaction) => {
    const counted = {
      get: (ref) => {
        reads.push(ref.path);
        return transaction.get(ref);
      },
      set: (ref, data) => transaction.set(ref, data),
      delete: (ref) => transaction.delete(ref),
    };
    const stage = await stageTeamsInTransaction({
      transaction: counted,
      firestore: db,
      uid,
      guard: () => true,
      base,
      local,
      recoveryIds,
      sent: new Set(state.sent),
    });
    state.sent = [...(state.sent ?? []), ...stage.sent];
    stage.write();
    return stage;
  });
  if (lost) return;
  state.local = await mergeSavedTeams(
    await digestTeams(local),
    state.local,
    committed.teams.map((entry) => ({ id: entry.id, team: entry })),
    recoveryIds
  );
  state.base = committed.cloud;
  state.sent = [];
  return { reads, pending: committed.pending };
};

const parentOf = async (uid) =>
  (await getDoc(doc(admin(), 'users', uid))).data();
const childOf = async (uid, id) =>
  (await getDoc(doc(admin(), 'users', uid, 'teams', id))).data();
const names = (state) => state.local.map(({ name }) => name);
const hashesOf = async (teams) =>
  (await digestTeams(teams)).map(({ full }) => full);

const seedVersion2 = async (uid, teams) => {
  const parent = doc(admin(), 'users', uid);
  await setDoc(parent, {
    schemaVersion: 2,
    teamIds: teams.map(({ id }) => id),
    updatedAt: serverTimestamp(),
  });
  await Promise.all(
    teams.map((entry) => setDoc(doc(parent, 'teams', entry.id), entry))
  );
};

test(
  'two devices converge and a quiet sync reads only the parent document',
  { skip },
  async () => {
    const phone = { base: null, local: [team('one'), team('two')] };
    const tablet = { base: null, local: [] };

    assert.equal((await sync('nina', phone)).reads.length, 1);
    const parent = await parentOf('nina');
    assert.equal(parent.schemaVersion, 3);
    assert.deepEqual(parent.teamIds, ['one', 'two']);
    assert.deepEqual(parent.teamHashes, await hashesOf(phone.local));

    assert.equal((await sync('nina', tablet)).reads.length, 3);
    assert.deepEqual(names(tablet), ['one', 'two']);
    assert.equal((await sync('nina', tablet)).reads.length, 1);
    assert.equal((await sync('nina', phone)).reads.length, 1);

    phone.local = [{ ...phone.local[0], name: 'Renamed' }, phone.local[1]];
    assert.equal((await sync('nina', phone)).reads.length, 1);
    assert.equal((await childOf('nina', 'one')).name, 'Renamed');

    assert.equal((await sync('nina', tablet)).reads.length, 2);
    assert.deepEqual(names(tablet), ['Renamed', 'two']);
    assert.equal((await sync('nina', tablet)).reads.length, 1);

    phone.local = [phone.local[0]];
    assert.equal((await sync('nina', phone)).reads.length, 1);
    assert.equal(await childOf('nina', 'two'), undefined);
    assert.equal((await sync('nina', tablet)).reads.length, 1);
    assert.deepEqual(names(tablet), ['Renamed']);
    assert.deepEqual((await parentOf('nina')).teamIds, ['one']);
  }
);

test(
  'a save whose confirmation was lost is not recovered as a copy',
  { skip },
  async () => {
    const state = { base: null, local: [team('one')] };
    await sync('rosa', state);
    state.local = [{ ...state.local[0], record: { wins: 1, losses: 0 } }];
    await sync('rosa', state, { lost: true });
    state.local = [{ ...state.local[0], record: { wins: 2, losses: 0 } }];
    await sync('rosa', state);

    assert.deepEqual(names(state), ['one']);
    assert.deepEqual((await parentOf('rosa')).teamIds, ['one']);
    assert.deepEqual((await childOf('rosa', 'one')).record, {
      wins: 2,
      losses: 0,
    });
  }
);

test(
  'a version 2 account upgrades to version 3 without recovered copies',
  { skip },
  async () => {
    const teams = [team('one'), team('two'), team('three')];
    await seedVersion2('omar', teams);
    await seedVersion2('paula', teams);
    const known = {
      base: await digestTeams(teams),
      local: structuredClone(teams),
    };
    const fresh = { base: null, local: structuredClone(teams) };

    for (const [uid, state] of [
      ['omar', known],
      ['paula', fresh],
    ]) {
      assert.equal((await sync(uid, state)).reads.length, 1 + teams.length);
      assert.deepEqual(names(state), ['one', 'two', 'three']);
      const upgraded = await parentOf(uid);
      assert.equal(upgraded.schemaVersion, 3);
      assert.deepEqual(upgraded.teamIds, ['one', 'two', 'three']);
      assert.deepEqual(upgraded.teamHashes, await hashesOf(teams));
      assert.equal((await sync(uid, state)).reads.length, 1);
    }
  }
);

test(
  'a first sync of many teams writes in capped passes until the cloud has them all',
  { skip },
  async () => {
    const many = Array.from({ length: TEAM_WRITE_LIMIT + 30 }, (_, i) =>
      team(`bulk${i}`)
    );
    const state = { base: null, local: many };

    assert.equal((await sync('quinn', state)).pending, true);
    assert.equal((await parentOf('quinn')).teamIds.length, TEAM_WRITE_LIMIT);
    assert.equal(state.local.length, many.length);

    assert.equal((await sync('quinn', state)).pending, false);
    const parent = await parentOf('quinn');
    assert.equal(parent.teamIds.length, many.length);
    assert.deepEqual(parent.teamHashes, await hashesOf(state.local));
    assert.equal(state.base.length, many.length);
  }
);
