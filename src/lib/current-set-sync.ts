import {
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';
import {
  inspectRawCurrentSet,
  mergeCurrentSets,
  resolveLegacyDuplicates,
  stageCurrentSets,
  type CurrentSet,
  type CurrentSetCandidate,
  type CurrentSetStage,
} from './current-sets.ts';
import { hashText } from './team-digest.ts';
import { canonicalSnapshot } from './team-history.ts';

export const currentSetCloudReadError =
  'Cloud in-game sets could not be read. Existing data has been left untouched.';

const currentSetIdPattern = /^[a-z0-9]{1,1500}$/;
const setHashPattern = /^[0-9a-f]{32}$/;
const fetchBatch = 50;

const setHash = (entry: CurrentSet) =>
  hashText(canonicalSnapshot({ id: entry.id, member: entry.member }));

export interface CurrentSetCloudDocument {
  id: string;
  data: unknown;
}

export interface CurrentSetCloudProbe {
  id: string;
  data: unknown | null;
}

export interface CurrentSetCloudSnapshot {
  setIds: string[];
  canonical: CurrentSet[];
  stored: { setIds: string[]; entries: CurrentSet[] };
  manifest: unknown | null;
}

export function watchCurrentSetDocument(
  reference: DocumentReference,
  valid: () => boolean,
  changed: (snapshot: DocumentSnapshot) => void,
  failed: (error: unknown) => void
) {
  return onSnapshot(
    reference,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites || !valid()) return;
      try {
        changed(snapshot);
      } catch (error) {
        failed(error);
      }
    },
    failed
  );
}

export interface CurrentSetCloudListing {
  manifest: unknown | null;
  setIds: string[];
  listed: CurrentSetCloudDocument[];
  candidates: CurrentSetCandidate[];
}

function failCloudRead(): never {
  throw new Error(currentSetCloudReadError);
}

function currentSetIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 1500) return failCloudRead();
  let previous = '';
  for (const id of value) {
    if (
      typeof id !== 'string' ||
      !currentSetIdPattern.test(id) ||
      (previous !== '' && previous >= id)
    )
      return failCloudRead();
    previous = id;
  }
  return value as string[];
}

interface SetManifest {
  ids: string[];
  hashes: string[] | null;
}

function readManifest(value: unknown | null): SetManifest {
  if (value === null) return { ids: [], hashes: null };
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return failCloudRead();
  const manifest = value as Record<string, unknown>;
  if (!(manifest.updatedAt instanceof Timestamp)) return failCloudRead();
  const keys = Object.keys(manifest).sort().join(',');
  if (keys === 'schemaVersion,setIds,updatedAt' && manifest.schemaVersion === 1)
    return { ids: currentSetIds(manifest.setIds), hashes: null };
  if (
    keys !== 'schemaVersion,setHashes,setIds,updatedAt' ||
    manifest.schemaVersion !== 2
  )
    return failCloudRead();
  const ids = currentSetIds(manifest.setIds);
  const hashes = manifest.setHashes;
  if (
    !Array.isArray(hashes) ||
    hashes.length !== ids.length ||
    !hashes.every(
      (hash) => typeof hash === 'string' && setHashPattern.test(hash)
    )
  )
    return failCloudRead();
  return { ids, hashes: hashes as string[] };
}

function decodeCloudDocument(
  document: CurrentSetCloudDocument
): CurrentSetCandidate {
  try {
    const candidate = inspectRawCurrentSet(document.data);
    if (candidate.originalId !== document.id) return failCloudRead();
    return candidate;
  } catch {
    return failCloudRead();
  }
}

function listedCandidates(
  setIds: string[],
  documents: CurrentSetCloudDocument[]
): CurrentSetCandidate[] {
  if (documents.length !== setIds.length) return failCloudRead();
  const expected = new Set(setIds);
  const found = new Set<string>();
  const candidates: CurrentSetCandidate[] = [];
  for (const document of documents) {
    const candidate = decodeCloudDocument(document);
    if (!expected.has(candidate.originalId) || found.has(candidate.originalId))
      return failCloudRead();
    found.add(candidate.originalId);
    candidates.push(candidate);
  }
  if (found.size !== expected.size) return failCloudRead();
  return candidates.sort((a, b) =>
    a.originalId < b.originalId ? -1 : a.originalId > b.originalId ? 1 : 0
  );
}

export function inspectCurrentSetCloud(
  manifest: unknown | null,
  listed: CurrentSetCloudDocument[]
): CurrentSetCloudListing {
  const setIds = readManifest(manifest).ids;
  const candidates = listedCandidates(setIds, listed);
  return { manifest, setIds, listed, candidates };
}

function aliasProbeIds(
  setIds: string[],
  candidates: readonly CurrentSetCandidate[]
): string[] {
  const listed = new Set(setIds);
  const ids = new Set<string>();
  for (const candidate of candidates)
    if (candidate.originalId !== candidate.id && !listed.has(candidate.id))
      ids.add(candidate.id);
  return [...ids].sort();
}

export function decodeCurrentSetCloud(
  input: CurrentSetCloudListing,
  probes: CurrentSetCloudProbe[]
): CurrentSetCloudSnapshot {
  const { manifest, setIds, listed, candidates } = input;
  const probeIds = aliasProbeIds(setIds, candidates);
  if (probes.length !== probeIds.length) return failCloudRead();

  const probeById = new Map<string, CurrentSetCloudProbe>();
  for (const probe of probes) {
    if (!probe || typeof probe !== 'object' || Array.isArray(probe))
      return failCloudRead();
    const { id } = probe;
    if (!probeIds.includes(id) || probeById.has(id)) return failCloudRead();
    probeById.set(id, probe);
  }
  if (probeById.size !== probeIds.length) return failCloudRead();

  for (const id of probeIds) {
    const probe = probeById.get(id);
    if (!probe) return failCloudRead();
    if (probe.data !== null) decodeCloudDocument(probe);
  }

  const resolved = resolveLegacyDuplicates(candidates);
  const canonicalIds = new Set<string>();
  for (const { id } of resolved) {
    if (canonicalIds.has(id)) return failCloudRead();
    canonicalIds.add(id);
  }
  const storedEntries = new Map<string, CurrentSet>();
  for (const { data } of listed) {
    const entry = data as CurrentSet;
    storedEntries.set(entry.id, entry);
  }
  for (const { data } of probes) {
    if (data === null) continue;
    const entry = data as CurrentSet;
    storedEntries.set(entry.id, entry);
  }

  return {
    setIds,
    canonical: resolved.map(({ id, member }) => ({ id, member })),
    stored: {
      setIds,
      entries: [...storedEntries.values()].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0
      ),
    },
    manifest,
  };
}

export function assertCurrent(guard: () => boolean): void {
  if (!guard()) throw new Error('Sync account changed.');
}

export async function getCurrent(
  transaction: Transaction,
  reference: DocumentReference,
  guard: () => boolean
): Promise<DocumentSnapshot> {
  assertCurrent(guard);
  const snapshot = await transaction.get(reference);
  assertCurrent(guard);
  return snapshot;
}

export async function readCurrentSetCloud(
  transaction: Transaction,
  firestore: Firestore,
  uid: string,
  guard: () => boolean,
  base: CurrentSet[] | null
): Promise<
  CurrentSetCloudSnapshot & {
    hashes: ReadonlyMap<string, string>;
    hashed: boolean;
  }
> {
  if (!uid || uid.includes('/')) return failCloudRead();
  if (!navigator.onLine)
    throw new Error('Cloud in-game sets need a connection to sync.');
  assertCurrent(guard);
  const manifestSnapshot = await getCurrent(
    transaction,
    doc(firestore, 'users', uid, 'pokemonSetState', 'manifest'),
    guard
  );
  const manifest = manifestSnapshot.exists() ? manifestSnapshot.data() : null;
  const { ids, hashes } = readManifest(manifest);
  const held = new Map<string, CurrentSet>();
  if (hashes !== null && base !== null) {
    const position = new Map(ids.map((id, index) => [id, index]));
    await Promise.all(
      base.map(async (entry) => {
        const index = position.get(entry.id);
        if (index !== undefined && (await setHash(entry)) === hashes[index])
          held.set(entry.id, { id: entry.id, member: entry.member });
      })
    );
  }
  const missing = ids.filter((id) => !held.has(id));
  const fetched = new Map<string, unknown>();
  for (let start = 0; start < missing.length; start += fetchBatch)
    await Promise.all(
      missing.slice(start, start + fetchBatch).map(async (id) => {
        const child = await getCurrent(
          transaction,
          doc(firestore, 'users', uid, 'pokemonSets', id),
          guard
        );
        if (!child.exists()) return failCloudRead();
        fetched.set(id, child.data());
      })
    );
  const listed: CurrentSetCloudDocument[] = ids.map((id) => ({
    id,
    data: held.get(id) ?? fetched.get(id),
  }));

  const listing = inspectCurrentSetCloud(manifest, listed);
  const probes: CurrentSetCloudProbe[] = [];
  for (const id of aliasProbeIds(listing.setIds, listing.candidates)) {
    const child = await getCurrent(
      transaction,
      doc(firestore, 'users', uid, 'pokemonSets', id),
      guard
    );
    probes.push({
      id,
      data: child.exists() ? child.data() : null,
    });
  }
  const setHashes = new Map<string, string>(
    hashes !== null
      ? ids.map((id, index) => [id, hashes[index]] as const)
      : await Promise.all(
          listing.candidates.map(
            async (candidate) =>
              [
                candidate.originalId,
                await setHash({
                  id: candidate.originalId,
                  member: candidate.member,
                }),
              ] as const
          )
        )
  );
  return {
    ...decodeCurrentSetCloud(listing, probes),
    hashes: setHashes,
    hashed: hashes !== null,
  };
}

export interface CurrentSetTransactionInput {
  transaction: Transaction;
  firestore: Firestore;
  uid: string;
  guard: () => boolean;
  base: CurrentSet[] | null;
  local: CurrentSet[];
}

export async function stageCurrentSetsInTransaction(
  input: CurrentSetTransactionInput
): Promise<CurrentSetStage> {
  const cloud = await readCurrentSetCloud(
    input.transaction,
    input.firestore,
    input.uid,
    input.guard,
    input.base
  );
  const desired = mergeCurrentSets(input.base, input.local, cloud.canonical);
  const stage = stageCurrentSets(cloud.canonical, desired, cloud.stored);
  const written = new Map(
    await Promise.all(
      stage.writes.map(
        async (entry) => [entry.id, await setHash(entry)] as const
      )
    )
  );
  const setHashes = stage.setIds.map(
    (id) => written.get(id) ?? cloud.hashes.get(id) ?? failCloudRead()
  );
  if (
    cloud.manifest === null ||
    !cloud.hashed ||
    canonicalSnapshot(stage.setIds) !== canonicalSnapshot(cloud.setIds) ||
    stage.writes.length
  ) {
    for (const entry of stage.writes) {
      assertCurrent(input.guard);
      input.transaction.set(
        doc(input.firestore, 'users', input.uid, 'pokemonSets', entry.id),
        entry
      );
    }
    assertCurrent(input.guard);
    input.transaction.set(
      doc(input.firestore, 'users', input.uid, 'pokemonSetState', 'manifest'),
      {
        schemaVersion: 2,
        setIds: stage.setIds,
        setHashes,
        updatedAt: serverTimestamp(),
      }
    );
  }
  return stage;
}
