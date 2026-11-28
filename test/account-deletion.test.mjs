import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { deleteUserData } from '../src/lib/account-deletion.ts';
import { uploadSyncFailures } from '../src/lib/sync-reports.ts';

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
  if (!clients.has(uid)) clients.set(uid, client(uid, { sub: uid }));
  return clients.get(uid);
};
let adminDb;
const admin = () => (adminDb ??= client('admin', 'owner'));

const tokenId = (uid, index) =>
  createHash('sha256').update(`${uid}-${index}`).digest('hex');

const seed = async (uid, { teams = 0, sets = 0, tokens = 0 } = {}) => {
  const db = admin();
  const teamIds = Array.from({ length: teams }, (_, i) => `${uid}team${i}`);
  const setIds = Array.from({ length: sets }, (_, i) => `${uid}set${i}`);
  const parent = doc(db, 'users', uid);
  const updatedAt = serverTimestamp();
  const teamHashes = teamIds.map((id) =>
    createHash('sha256').update(id).digest('hex').slice(0, 32)
  );
  await setDoc(parent, { schemaVersion: 3, teamIds, teamHashes, updatedAt });
  await Promise.all([
    ...teamIds.map((id) => setDoc(doc(parent, 'teams', id), { id })),
    setDoc(doc(parent, 'pokemonSetState', 'manifest'), {
      schemaVersion: 1,
      setIds,
      updatedAt,
    }),
    ...setIds.map((id) =>
      setDoc(doc(parent, 'pokemonSets', id), {
        id,
        member: {
          pokemon: 'Pikachu',
          item: null,
          ability: null,
          moves: [],
          nature: null,
          spread: null,
        },
      })
    ),
    setDoc(doc(parent, 'catalogState', 'regulations'), {
      schemaVersion: 1,
      entries: [],
      updatedAt,
    }),
    setDoc(doc(parent, 'pokemonSetState', 'counts'), {
      schemaVersion: 1,
      entries: [{ id: 'pikachu', count: 2, at: 1 }],
      updatedAt,
    }),
    setDoc(doc(parent, 'profile', 'settings'), {
      schemaVersion: 1,
      format: 'singles',
      at: 1,
      updatedAt,
    }),
    ...Array.from({ length: tokens }, (_, i) =>
      setDoc(doc(db, 'pushTokens', tokenId(uid, i)), {
        uid,
        updatedAt,
        ...(i === 0 && { format: 'singles' }),
      })
    ),
  ]);
  return { teamIds, setIds };
};

const exists = async (...path) =>
  (await getDoc(doc(admin(), ...path))).exists();
const size = async (ref) => (await getDocs(ref)).size;
const tokensOf = (uid) =>
  query(collection(admin(), 'pushTokens'), where('uid', '==', uid));
const reportsOf = (uid) =>
  query(collection(admin(), 'syncFailures'), where('uid', '==', uid));
const entry = {
  at: '2026-11-19T10:00:00.000Z',
  step: 'teams',
  code: 'unavailable',
  message: 'x'.repeat(3000),
  cause: '',
  online: false,
  visible: true,
  version: '1.2.3',
};
const day = 24 * 60 * 60 * 1000;

test(
  'deletes every cloud document the account owns and nothing else',
  { skip },
  async () => {
    await seed('alice', { teams: 2, sets: 2, tokens: 2 });
    const bob = await seed('bob', { teams: 1, sets: 1, tokens: 1 });

    await deleteUserData(as('alice'), 'alice');

    assert.equal(await exists('users', 'alice'), false);
    assert.equal(
      await exists('users', 'alice', 'pokemonSetState', 'manifest'),
      false
    );
    assert.equal(
      await exists('users', 'alice', 'pokemonSetState', 'counts'),
      false
    );
    assert.equal(
      await exists('users', 'alice', 'catalogState', 'regulations'),
      false
    );
    assert.equal(await exists('users', 'alice', 'profile', 'settings'), false);
    assert.equal(await size(collection(admin(), 'users', 'alice', 'teams')), 0);
    assert.equal(
      await size(collection(admin(), 'users', 'alice', 'pokemonSets')),
      0
    );
    assert.equal(await size(tokensOf('alice')), 0);
    assert.equal(await exists('users', 'bob'), true);
    assert.equal(await exists('users', 'bob', 'teams', bob.teamIds[0]), true);
    assert.equal(
      await exists('users', 'bob', 'pokemonSets', bob.setIds[0]),
      true
    );
    assert.equal(await exists('pushTokens', tokenId('bob', 0)), true);
    assert.equal(await exists('users', 'bob', 'profile', 'settings'), true);
  }
);

test(
  'deletes an account that has only the parent document',
  { skip },
  async () => {
    await setDoc(doc(admin(), 'users', 'carol'), {
      schemaVersion: 3,
      teamIds: [],
      teamHashes: [],
      updatedAt: serverTimestamp(),
    });

    await deleteUserData(as('carol'), 'carol');

    assert.equal(await exists('users', 'carol'), false);
  }
);

test('refuses to touch another account', { skip }, async () => {
  await seed('dave', { teams: 1 });
  const erin = await seed('erin', { teams: 1, tokens: 1 });

  await assert.rejects(deleteUserData(as('dave'), 'erin'), {
    code: 'permission-denied',
  });
  assert.equal(await exists('users', 'erin'), true);
  assert.equal(await exists('users', 'erin', 'teams', erin.teamIds[0]), true);
  await assert.rejects(getDocs(collection(client('anon'), 'pushTokens')), {
    code: 'permission-denied',
  });
});

test(
  'uploads sync failure reports and deletes them with the account',
  { skip },
  async () => {
    await uploadSyncFailures(as('frank'), 'frank', [entry, 'garbage']);
    await uploadSyncFailures(as('grace'), 'grace', [entry]);

    const reports = (await getDocs(reportsOf('frank'))).docs.map((report) =>
      report.data()
    );
    assert.equal(reports.length, 2);
    const full = reports.find(({ step }) => step === 'teams');
    assert.equal(full.message.length, 2000);
    assert.equal(full.online, false);
    assert.equal(full.version, '1.2.3');
    const ttl = full.expireAt.toMillis() - Date.now();
    assert.ok(ttl > 89 * day && ttl < 91 * day);
    const empty = reports.find(({ step }) => step === '');
    assert.equal(empty.visible, false);

    await deleteUserData(as('frank'), 'frank');

    assert.equal(await size(reportsOf('frank')), 0);
    assert.equal(await size(reportsOf('grace')), 1);
  }
);

test('refuses sync failure reports for another account', { skip }, async () => {
  await assert.rejects(uploadSyncFailures(as('heidi'), 'ivan', [entry]), {
    code: 'permission-denied',
  });
  await assert.rejects(
    getDocs(collection(client('anon-reports'), 'syncFailures')),
    { code: 'permission-denied' }
  );
});

test('accepts only known battle formats', { skip }, async () => {
  const updatedAt = serverTimestamp();
  const settings = doc(as('judy'), 'users', 'judy', 'profile', 'settings');
  const token = doc(as('judy'), 'pushTokens', tokenId('judy', 0));

  await setDoc(settings, {
    schemaVersion: 1,
    format: 'singles',
    at: 1,
    updatedAt,
  });
  await setDoc(token, { uid: 'judy', format: 'singles', updatedAt });
  await assert.rejects(
    setDoc(settings, { schemaVersion: 1, format: 'triples', at: 2, updatedAt }),
    { code: 'permission-denied' }
  );
  await assert.rejects(
    setDoc(token, { uid: 'judy', format: 'triples', updatedAt }),
    { code: 'permission-denied' }
  );
});

const ids = (count) => Array.from({ length: count }, (_, i) => `team${i}`);
const hashes = (count) =>
  Array.from({ length: count }, (_, i) => String(i).padStart(32, '0'));

test(
  'accepts a version 3 team manifest up to 2,000 teams and rejects broken ones',
  { skip },
  async () => {
    const updatedAt = serverTimestamp();
    const parent = doc(as('kate'), 'users', 'kate');
    const manifest = (teamIds, teamHashes, extra = {}) => ({
      schemaVersion: 3,
      teamIds,
      teamHashes,
      updatedAt,
      ...extra,
    });

    await setDoc(parent, manifest(ids(2), hashes(2)));
    await setDoc(parent, manifest(ids(2000), hashes(2000)));
    const rejected = [
      manifest(ids(2), hashes(1)),
      manifest(ids(1), hashes(2)),
      manifest(ids(2001), hashes(2001)),
      manifest(ids(1), 'x'),
      manifest(ids(1), hashes(1), { stray: true }),
      { schemaVersion: 3, teamIds: ids(1), updatedAt },
    ];
    for (const data of rejected)
      await assert.rejects(setDoc(parent, data), { code: 'permission-denied' });
    const stored = (await getDoc(doc(admin(), 'users', 'kate'))).data();
    assert.equal(stored.teamIds.length, 2000);
  }
);

test(
  'accepts version 2 writes until the account reaches version 3',
  { skip },
  async () => {
    const updatedAt = serverTimestamp();
    const version2 = (count) => ({
      schemaVersion: 2,
      teamIds: ids(count),
      updatedAt,
    });
    const version3 = (count) => ({
      schemaVersion: 3,
      teamIds: ids(count),
      teamHashes: hashes(count),
      updatedAt,
    });
    const parent = doc(as('leo'), 'users', 'leo');

    await setDoc(parent, version2(1));
    await setDoc(parent, version2(2));
    await assert.rejects(setDoc(doc(as('mia'), 'users', 'mia'), version2(51)), {
      code: 'permission-denied',
    });
    await setDoc(parent, version3(2));
    await assert.rejects(setDoc(parent, version2(2)), {
      code: 'permission-denied',
    });
    const stored = (await getDoc(doc(admin(), 'users', 'leo'))).data();
    assert.equal(stored.schemaVersion, 3);

    await setDoc(doc(admin(), 'users', 'mia'), { teams: [] });
    await setDoc(doc(as('mia'), 'users', 'mia'), version3(0));
  }
);
