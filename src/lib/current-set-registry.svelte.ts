import { onMount } from 'svelte';
import type { Member } from './catalog.ts';
import {
  currentSetsChangedEvent,
  readCurrentSets,
  recordSingleCopies,
  type CurrentSet,
} from './current-sets.ts';
import { notify } from './notifications.ts';
import { pushNow, sync } from './sync.svelte';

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

export function autoRecordTeam(members: Member[]): void {
  try {
    if (!currentSetOwnerMatches()) return;
    const { changed, skipped } = recordSingleCopies(localStorage, members);
    if (changed) {
      announceCurrentSetsChanged();
    }
    if (skipped)
      notify(
        `${skipped} Pokémon ${skipped === 1 ? 'has' : 'have'} several in-game sets. Open the team and record to choose which to replace.`
      );
    else if (changed)
      notify("Recorded this team's in-game sets on this device.");
  } catch (error) {
    notify(
      `Could not record in-game sets. ${error instanceof Error ? error.message : String(error)}`
    );
  }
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
      const latest = readCurrentSets(localStorage);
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
