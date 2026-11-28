import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { pokemonId } from '../src/lib/catalog.ts';
import { stageCurrentSetsInTransaction } from '../src/lib/current-set-sync.ts';
import {
  readCurrentSetsValue,
  rebaseStagedCurrentSets,
} from '../src/lib/current-sets.ts';

Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = !host && 'needs the Firestore emulator: npm run test:rules';
const apps = [];

after(() => Promise.all(apps.map((app) => deleteApp(app))));

const client = (name, token) => {
  const app = initializeApp({ projectId: 'demo-champions-atlas' }, name);
  apps.push(app);
  const db = getFirestore(app);
  const [hostname, port] = host.split(':');
  connectFirestoreEmulator(
    db,
    hostname,
    Number(port),
    token ? { mockUserToken: token } : undefined
  );
  return db;
};

const clients = new Map();
const as = (uid) => {
  if (!clients.has(uid)) clients.set(uid, client(`set-${uid}`, { sub: uid }));
  return clients.get(uid);
};
let adminDb;
const admin = () => (adminDb ??= client('set-admin', 'owner'));

const set = (name, item = null) => ({
  id: pokemonId(name),
  member: {
    pokemon: name,
    item,
    ability: null,
    moves: ['Protect'],
    nature: null,
    spread: null,
  },
});

const sync = async (uid, state) => {
  const db = as(uid);
  const reads = [];
  const stage = await runTransaction(db, (transaction) => {
    const counted = {
      get: (ref) => {
        reads.push(ref.path);
        return transaction.get(ref);
      },
      set: (ref, data) => transaction.set(ref, data),
    };
    return stageCurrentSetsInTransaction({
      transaction: counted,
      firestore: db,
      uid,
      guard: () => true,
      base: state.base,
      local: state.local,
    });
  });
  const rebased = rebaseStagedCurrentSets(state.local, state.local, stage);
  state.local = readCurrentSetsValue(rebased.local);
  state.base = readCurrentSetsValue(rebased.base);
  return reads;
};

const manifestOf = async (uid) =>
  (
    await getDoc(doc(admin(), 'users', uid, 'pokemonSetState', 'manifest'))
  ).data();
const items = (state) =>
  Object.fromEntries(state.local.map(({ id, member }) => [id, member.item]));

test(
  'two devices converge and a quiet sync reads exactly 1 document',
  { skip },
  async () => {
    const a = set('Garchomp');
    const b = set('Incineroar');
    const phone = { base: null, local: [a, b] };
    const tablet = { base: null, local: [] };

    assert.equal((await sync('ivy', phone)).length, 1);
    const manifest = await manifestOf('ivy');
    assert.equal(manifest.schemaVersion, 2);
    assert.equal(manifest.setIds.length, 2);
    assert.equal(manifest.setHashes.length, 2);
    for (const hash of manifest.setHashes) assert.match(hash, /^[0-9a-f]{32}$/);

    assert.equal((await sync('ivy', tablet)).length, 3);
    assert.deepEqual(items(tablet), { [a.id]: null, [b.id]: null });
    assert.equal((await sync('ivy', tablet)).length, 1);

    phone.local = phone.local.map((entry) =>
      entry.id === a.id ? set('Garchomp', 'Choice Scarf') : entry
    );
    await sync('ivy', phone);
    assert.equal((await sync('ivy', tablet)).length, 2);
    assert.equal(items(tablet)[a.id], 'Choice Scarf');
  }
);

test(
  'a removed set leaves the manifest and the other device',
  { skip },
  async () => {
    const a = set('Rillaboom');
    const b = set('Amoonguss');
    const phone = { base: null, local: [a, b] };
    const tablet = { base: null, local: [] };
    await sync('rue', phone);
    await sync('rue', tablet);

    phone.local = phone.local.filter(({ id }) => id !== b.id);
    await sync('rue', phone);
    const manifest = await manifestOf('rue');
    assert.deepEqual(manifest.setIds, [a.id]);
    assert.equal(manifest.setHashes.length, 1);

    assert.equal((await sync('rue', tablet)).length, 1);
    assert.deepEqual(
      tablet.local.map(({ id }) => id),
      [a.id]
    );
  }
);

test('a version 1 manifest upgrades: reads 4 then 1', { skip }, async () => {
  const seeded = [set('Garchomp'), set('Incineroar'), set('Rillaboom')].sort(
    (x, y) => (x.id < y.id ? -1 : 1)
  );
  const user = doc(admin(), 'users', 'moss');
  await setDoc(doc(user, 'pokemonSetState', 'manifest'), {
    schemaVersion: 1,
    setIds: seeded.map(({ id }) => id),
    updatedAt: serverTimestamp(),
  });
  await Promise.all(
    seeded.map((entry) => setDoc(doc(user, 'pokemonSets', entry.id), entry))
  );

  const device = { base: null, local: [] };
  assert.equal((await sync('moss', device)).length, 4);
  const manifest = await manifestOf('moss');
  assert.equal(manifest.schemaVersion, 2);
  assert.equal(manifest.setHashes.length, 3);
  assert.equal(device.local.length, 3);
  assert.equal((await sync('moss', device)).length, 1);
});

test(
  'rules accept matching v2 manifests and block v1 over v2',
  { skip },
  async () => {
    const manifest = (uid) =>
      doc(as(uid), 'users', uid, 'pokemonSetState', 'manifest');
    const hash = '0'.repeat(32);

    await setDoc(manifest('fern'), {
      schemaVersion: 2,
      setIds: ['garchomp', 'incineroar'],
      setHashes: [hash, hash],
      updatedAt: serverTimestamp(),
    });
    await assert.rejects(
      setDoc(manifest('fern'), {
        schemaVersion: 2,
        setIds: ['garchomp', 'incineroar'],
        setHashes: [hash],
        updatedAt: serverTimestamp(),
      }),
      { code: 'permission-denied' }
    );
    await assert.rejects(
      setDoc(manifest('fern'), {
        schemaVersion: 1,
        setIds: ['garchomp'],
        updatedAt: serverTimestamp(),
      }),
      { code: 'permission-denied' }
    );
    await setDoc(manifest('sage'), {
      schemaVersion: 1,
      setIds: ['garchomp'],
      updatedAt: serverTimestamp(),
    });
  }
);
