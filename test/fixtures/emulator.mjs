import { after } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
export const skip = !host && 'needs the Firestore emulator: npm run test:rules';

const apps = [];
after(() => Promise.all(apps.map((app) => deleteApp(app))));

export const emulator = (prefix = '') => {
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
    if (!clients.has(uid))
      clients.set(uid, client(`${prefix}${uid}`, { sub: uid }));
    return clients.get(uid);
  };
  let adminDb;
  const admin = () => (adminDb ??= client(`${prefix}admin`, 'owner'));

  return { client, as, admin };
};
