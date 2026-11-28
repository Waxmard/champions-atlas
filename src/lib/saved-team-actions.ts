import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { Team } from './catalog';
import { pushNow } from './sync.svelte';
import {
  addCatalogToWishlist,
  removeWishlistedTeam,
  useCatalogTeam,
  wishlistedCatalogEntries,
} from './team-collections';
import { teamStore } from './team-db';
import { SavedTeamError } from './team-store';
import type { SavedTeam } from './workbench';

export const SAVE_FAILURE =
  'Could not save this team. Check app storage access and available space. Existing saved teams were not replaced.';

export function readSavedTeamsState(): {
  saved: readonly SavedTeam[];
  error: string;
} {
  try {
    return { saved: teamStore.teams(), error: '' };
  } catch {
    return {
      saved: [],
      error:
        'Saved teams could not be read, so Wishlist and Save are unavailable. Check app storage access.',
    };
  }
}

export async function toggleCatalogWishlist(team: Team): Promise<{
  error: string;
  status: string;
}> {
  try {
    const matches = wishlistedCatalogEntries(teamStore.teams(), team);
    if (matches.length > 1) {
      return {
        error:
          'Multiple copies are in Wishlist. Remove them from Wishlist individually.',
        status: '',
      };
    }
    const entry = matches[0];
    if (!entry) {
      await addCatalogToWishlist(teamStore, team);
      void pushNow();
      return { error: '', status: 'Added to Wishlist.' };
    }
    await removeWishlistedTeam(teamStore, entry.id);
    void pushNow();
    return { error: '', status: 'Removed from Wishlist.' };
  } catch (error) {
    return {
      error: error instanceof SavedTeamError ? error.message : SAVE_FAILURE,
      status: '',
    };
  }
}

export async function openCatalogTeam(team: Team): Promise<string> {
  let entry: SavedTeam;
  try {
    entry = await useCatalogTeam(teamStore, team);
  } catch (error) {
    return error instanceof SavedTeamError ? error.message : SAVE_FAILURE;
  }
  void pushNow();
  try {
    await goto(resolve(`saved?team=${encodeURIComponent(entry.id)}`));
  } catch {
    return 'Could not open Saved. Your team was saved.';
  }
  return '';
}
