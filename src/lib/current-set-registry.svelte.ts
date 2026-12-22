import { onMount } from 'svelte';
import {
  baseFormMember,
  currentSetsChangedEvent,
  readCurrentSets,
  recordKnownCopies,
  removeCurrentSet,
  undecidedMembers,
  type CurrentSet,
} from './current-sets.ts';
import type { Member } from './catalog.ts';
import { notify } from './notifications.ts';
import { pushNow, sync } from './sync.svelte';
import {
  applyGameResults,
  forgetRecordedCopy,
  isSavedTeam,
  rememberRecordedCopies,
  savedFormat,
  type GameTally,
} from './team-collections.ts';
import { teamStore } from './team-db.ts';
import type { SavedTeam } from './workbench.ts';

const ownerKey = 'champions-atlas:sync-owner:v2';
const ownershipError = 'Sync account changed. Reopen the team to continue.';

export function currentSetOwnerMatches(): boolean {
  if (!sync.configured) return true;
  const owner = localStorage.getItem(ownerKey);
  const user = sync.user;
  if (!user) return owner === null;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  return !!projectId && owner === `${projectId}:${user.uid}`;
}

export function announceCurrentSetsChanged(): void {
  void pushNow();
  window.dispatchEvent(new Event(currentSetsChangedEvent));
}

export function rememberCopies(
  teamId: string,
  sets: readonly CurrentSet[],
  preferred?: Readonly<Record<string, string>>
): void {
  pinsWritten(rememberRecordedCopies(teamStore, teamId, sets, preferred));
}

export function removeCopy(id: string): CurrentSet[] {
  const sets = removeCurrentSet(localStorage, id);
  announceCurrentSetsChanged();
  pinsWritten(forgetRecordedCopy(teamStore, id));
  return sets;
}

function pinsWritten(task: Promise<boolean>): void {
  void task.then(
    (changed) => {
      if (!changed) return;
      void pushNow();
      window.dispatchEvent(new Event(currentSetsChangedEvent));
    },
    () => notify('Could not remember which in-game set this team uses.')
  );
}

export const severalSetsNotice = (count: number) =>
  `${count} Pokémon ${count === 1 ? 'has' : 'have'} several in-game sets. Tap the controller icon on the Pokémon's card to choose.`;

type CopyPrompt = {
  team: SavedTeam;
  members: Member[];
  sets: readonly CurrentSet[];
};
let pendingCopies = $state.raw<CopyPrompt | null>(null);
export const copyPrompt = {
  get current() {
    return pendingCopies;
  },
  set(next: CopyPrompt | null) {
    pendingCopies = next;
  },
};

export function autoRecordTeam(team: SavedTeam, quiet = false): void {
  try {
    if (!currentSetOwnerMatches()) return;
    const scope = { members: team.members, format: savedFormat(team) };
    const { changed } = recordKnownCopies(
      localStorage,
      team.members,
      team.recordedCopies,
      scope
    );
    const sets = readCurrentSets(localStorage);
    rememberCopies(team.id, sets);
    if (changed) {
      announceCurrentSetsChanged();
    }
    const members = quiet
      ? []
      : undecidedMembers(sets, team.members, team.recordedCopies, scope);
    if (members.length) copyPrompt.set({ team, members, sets });
    else if (changed)
      notify("Recorded this team's in-game sets on this device.");
  } catch (error) {
    notify(
      `Could not record in-game sets. ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function applyPlayedResults(
  results: GameTally[]
): Promise<boolean> {
  if (!(await applyGameResults(teamStore, results))) return false;
  for (const team of teamStore.teams())
    if (
      team.current &&
      isSavedTeam(team) &&
      results.some(
        ({ teamId, wins, losses }) => teamId === team.id && (wins || losses)
      )
    )
      autoRecordTeam(team, true);
  return true;
}

export function createCurrentSetRegistry() {
  let sets = $state<CurrentSet[] | null>(null);
  let error = $state('');

  function refresh(): CurrentSet[] | null {
    try {
      if (!currentSetOwnerMatches()) {
        sets = null;
        error = ownershipError;
        return null;
      }
      const latest = readCurrentSets(localStorage).map((entry) => {
        const member = baseFormMember(entry.member);
        return member === entry.member ? entry : { id: entry.id, member };
      });
      sets = latest;
      error = '';
      return latest;
    } catch (caught) {
      sets = null;
      error = caught instanceof Error ? caught.message : String(caught);
      return null;
    }
  }

  $effect(() => {
    void sync.revision;
    void sync.authResolved;
    void sync.user;
    refresh();
  });

  onMount(() => {
    window.addEventListener(currentSetsChangedEvent, refresh);
    return () => {
      window.removeEventListener(currentSetsChangedEvent, refresh);
    };
  });

  return {
    get sets() {
      return sets;
    },
    get error() {
      return error;
    },
    refresh,
  };
}
