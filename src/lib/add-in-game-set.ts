import type { Member } from './catalog.ts';
import { catalogState } from './catalog-runtime.svelte.ts';
import { announceCurrentSetsChanged } from './current-set-registry.svelte.ts';
import { addCurrentSet, inGameId, type CurrentSet } from './current-sets.ts';
import { updateSetText } from './paste.ts';
import { commonSet } from './swap-suggestions.ts';

export function addCommonSet(
  name: string,
  { fallback, form }: { fallback?: Member; form?: string } = {}
): CurrentSet {
  const { teams, currentRegulation } = catalogState.catalog;
  const id = inGameId({ pokemon: name, ability: null });
  const keep = (member: Member) => inGameId(member) === id;
  const base = commonSet(name, teams, currentRegulation, keep) ??
    commonSet(name, catalogState.all.teams, currentRegulation, keep) ??
    fallback ?? {
      pokemon: name,
      item: null,
      ability: null,
      nature: null,
      spread: null,
      moves: [],
    };
  const seed: Member = { ...base, pokemon: form ?? base.pokemon, item: null };
  if (base.set) seed.set = updateSetText(base, seed);
  const entry = addCurrentSet(localStorage, seed);
  announceCurrentSetsChanged();
  return entry;
}
