import {
  doc,
  serverTimestamp,
  Timestamp,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';
import { assertCurrent, getCurrent } from './current-set-sync.ts';
import { digestTeams, type TeamDigest } from './team-digest.ts';
import {
  cloudReadError,
  idsToFetch,
  mergeSavedTeams,
  planTeamWrites,
  sameDigestList,
  validateTeamIds,
  type RemoteTeam,
} from './team-sync.ts';
import { parseSavedTeams, type SavedTeam } from './workbench.ts';

const fetchBatch = 50;
const hashPattern = /^[0-9a-f]{32}$/;

interface TeamTransactionInput {
  transaction: Transaction;
  firestore: Firestore;
  uid: string;
  guard: () => boolean;
  base: TeamDigest[] | null;
  local: readonly SavedTeam[];
  recoveryIds: Map<string, string>;
  sent: ReadonlySet<string>;
}

interface TeamStage {
  teams: SavedTeam[];
  cloud: TeamDigest[];
  pending: boolean;
  sent: string[];
  write: () => void;
}

interface Parent {
  kind: 'absent' | 'legacy' | 'v2' | 'v3';
  ids: string[];
  hashes: string[] | null;
  inline: SavedTeam[];
}

function readParent(data: DocumentData | undefined): Parent {
  if (!data) return { kind: 'absent', ids: [], hashes: null, inline: [] };
  try {
    if (!('schemaVersion' in data)) {
      const inline = parseSavedTeams(data.teams);
      return {
        kind: 'legacy',
        ids: validateTeamIds(inline.map(({ id }) => id)),
        hashes: null,
        inline,
      };
    }
    const v3 = data.schemaVersion === 3;
    if (
      (!v3 && data.schemaVersion !== 2) ||
      Object.keys(data).length !== (v3 ? 4 : 3) ||
      !(data.updatedAt instanceof Timestamp)
    )
      throw new Error(cloudReadError);
    const ids = validateTeamIds(data.teamIds);
    if (!v3) return { kind: 'v2', ids, hashes: null, inline: [] };
    const hashes: unknown = data.teamHashes;
    if (
      !Array.isArray(hashes) ||
      hashes.length !== ids.length ||
      !hashes.every(
        (hash) => typeof hash === 'string' && hashPattern.test(hash)
      )
    )
      throw new Error(cloudReadError);
    return { kind: 'v3', ids, hashes, inline: [] };
  } catch (cause) {
    throw new Error(cloudReadError, { cause });
  }
}

async function fetchTeams(
  transaction: Transaction,
  firestore: Firestore,
  uid: string,
  ids: readonly string[],
  guard: () => boolean
): Promise<Map<string, SavedTeam>> {
  const found = new Map<string, SavedTeam>();
  for (let start = 0; start < ids.length; start += fetchBatch)
    await Promise.all(
      ids.slice(start, start + fetchBatch).map(async (teamId) => {
        assertCurrent(guard);
        const child = await transaction
          .get(doc(firestore, 'users', uid, 'teams', teamId))
          .catch((cause: unknown) => {
            throw new Error(cloudReadError, { cause });
          });
        assertCurrent(guard);
        if (!child.exists() || child.data().id !== teamId)
          throw new Error(cloudReadError);
        try {
          found.set(teamId, parseSavedTeams([child.data()])[0]);
        } catch (cause) {
          throw new Error(cloudReadError, { cause });
        }
      })
    );
  return found;
}

async function heldDigests(
  ids: readonly string[],
  bodies: ReadonlyMap<string, SavedTeam>,
  base: readonly TeamDigest[] | null
): Promise<TeamDigest[]> {
  const stored = new Map(base?.map((digest) => [digest.id, digest]));
  const fetched = new Map(
    (await digestTeams([...bodies.values()])).map((digest) => [
      digest.id,
      digest,
    ])
  );
  return ids.map((id) => {
    const digest = fetched.get(id) ?? stored.get(id);
    if (!digest) throw new Error(cloudReadError);
    return digest;
  });
}

export async function stageTeamsInTransaction(
  input: TeamTransactionInput
): Promise<TeamStage> {
  const { transaction, firestore, uid, guard, base, local, recoveryIds, sent } =
    input;
  const parentRef = doc(firestore, 'users', uid);
  const parent = readParent(
    (await getCurrent(transaction, parentRef, guard)).data()
  );
  const children = parent.kind === 'v2' || parent.kind === 'v3';
  const bodies = children
    ? await fetchTeams(
        transaction,
        firestore,
        uid,
        idsToFetch(parent.ids, parent.hashes, base),
        guard
      )
    : new Map(parent.inline.map((team) => [team.id, team]));
  const remote: RemoteTeam[] = parent.ids.map((id) => ({
    id,
    team: bodies.get(id),
  }));
  const merged = await mergeSavedTeams(base, local, remote, recoveryIds, sent);
  validateTeamIds(merged.map(({ id }) => id));
  const held = children ? await heldDigests(parent.ids, bodies, base) : [];
  const plan = planTeamWrites(held, merged, await digestTeams(merged));
  const rewriteParent =
    parent.kind !== 'v3' || !sameDigestList(held, plan.cloud);
  const written = await digestTeams(plan.writes);
  return {
    teams: merged,
    cloud: plan.cloud,
    pending: plan.pending,
    sent: written.map(({ full }) => full),
    write() {
      for (const team of plan.writes) {
        assertCurrent(guard);
        transaction.set(doc(firestore, 'users', uid, 'teams', team.id), team);
      }
      for (const id of plan.deletes) {
        assertCurrent(guard);
        transaction.delete(doc(firestore, 'users', uid, 'teams', id));
      }
      if (rewriteParent) {
        assertCurrent(guard);
        transaction.set(parentRef, {
          schemaVersion: 3,
          teamIds: plan.cloud.map(({ id }) => id),
          teamHashes: plan.cloud.map(({ full }) => full),
          updatedAt: serverTimestamp(),
        });
      }
    },
  };
}
