import { canonicalSnapshot } from './team-history.ts';
import type { SavedTeam } from './workbench.ts';

export interface TeamDigest {
  id: string;
  full: string;
  content: string;
  collection?: 'wishlist';
  wishlistOrder?: number;
  savedOrder?: number;
  current?: true;
  favorite?: true;
}

export function withoutMetadata(team: SavedTeam): SavedTeam {
  const content = { ...team };
  delete content.wishlistOrder;
  delete content.savedOrder;
  delete content.current;
  delete content.favorite;
  return content;
}

const encoder = new TextEncoder();

export async function hashText(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(bytes, 0, 16), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

async function compute(team: SavedTeam): Promise<TeamDigest> {
  const [full, content] = await Promise.all([
    hashText(canonicalSnapshot(team)),
    hashText(canonicalSnapshot(withoutMetadata(team))),
  ]);
  return {
    id: team.id,
    full,
    content,
    ...(team.collection && { collection: team.collection }),
    ...(team.wishlistOrder !== undefined && {
      wishlistOrder: team.wishlistOrder,
    }),
    ...(team.savedOrder !== undefined && { savedOrder: team.savedOrder }),
    ...(team.current && { current: team.current }),
    ...(team.favorite && { favorite: team.favorite }),
  };
}

const digests = new WeakMap<SavedTeam, Promise<TeamDigest>>();

export function digestTeam(team: SavedTeam): Promise<TeamDigest> {
  let digest = digests.get(team);
  if (!digest) {
    digest = compute(team);
    digests.set(team, digest);
  }
  return digest;
}

export function digestTeams(
  teams: readonly SavedTeam[]
): Promise<TeamDigest[]> {
  return Promise.all(teams.map(digestTeam));
}
