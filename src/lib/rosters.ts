import { battleSpecies, resolveBattleForm } from './battle-forms.ts';
import type { Member, Team } from './catalog.ts';
import {
  browsePokemon,
  browsePokemonNames,
  formId,
  isMegaSpecies,
  pokemonId,
} from './pokemon-names.ts';
import rosterA from '../../scripts/data/champions-m-a.json' with { type: 'json' };
import rosterB from '../../scripts/data/champions-m-b.json' with { type: 'json' };
import rosterC from '../../scripts/data/champions-m-c.json' with { type: 'json' };
import rosterD from '../../scripts/data/champions-m-d.json' with { type: 'json' };

const rosters: Record<
  string,
  { pokemon: Record<string, string[]>; megas: Record<string, string> }
> = {
  'M-A': rosterA,
  'M-B': rosterB,
  'M-C': rosterC,
  'M-D': rosterD,
};

export const rosterRegulations = Object.keys(rosters);

export function withRegulationFallback<T extends { regulation: string }>(
  entries: readonly T[],
  current: string,
  enough = 10
): T[] {
  const newest = rosterRegulations.indexOf(current);
  if (newest < 0) return [...entries];
  const picked: T[] = [];
  for (let index = newest; index >= 0 && picked.length < enough; index--)
    picked.push(
      ...entries.filter(
        (entry) => entry.regulation === rosterRegulations[index]
      )
    );
  return picked;
}
const rosterNames = new Map<string, string[]>();
const rosterIds = new Map<string, Set<string>>();

export function rosterSpecies(regulation: string): string[] {
  let names = rosterNames.get(regulation);
  if (!names) {
    names = Object.values(rosters[regulation]?.pokemon ?? {}).flatMap(
      ([id]) => battleSpecies(id)?.name ?? []
    );
    rosterNames.set(regulation, names);
  }
  return names;
}

export function isRosterLegal(form: string, regulation: string): boolean {
  let ids = rosterIds.get(regulation);
  if (!ids) {
    ids = new Set(Object.values(rosters[regulation]?.pokemon ?? {}).flat());
    rosterIds.set(regulation, ids);
  }
  const mega = isMegaSpecies(form);
  return (
    ids.has(mega ? pokemonId(form) : formId(form)) &&
    (!mega || formId(form) in rosters[regulation].megas)
  );
}

const coverage = new Map<string, boolean>();

export function rosterCovers(regulation: string, other: string): boolean {
  const key = `${regulation}|${other}`;
  let covers = coverage.get(key);
  if (covers === undefined) {
    const current = rosters[regulation];
    const earlier = rosters[other];
    covers =
      !!current &&
      !!earlier &&
      Object.keys(earlier.pokemon).every((id) => id in current.pokemon) &&
      Object.keys(earlier.megas).every((id) => id in current.megas);
    coverage.set(key, covers);
  }
  return covers;
}

export const legalRegulations = (
  members: Pick<Member, 'pokemon' | 'item' | 'ability'>[]
): string[] =>
  rosterRegulations.filter((regulation) =>
    members.every((member) => {
      const form = resolveBattleForm(member);
      return form.error === null && isRosterLegal(form.pokemon, regulation);
    })
  );

export function notifiablePokemon(
  teams: readonly Pick<Team, 'members'>[],
  regulation: string
): string[] {
  const names = new Map<string, string>();
  for (const name of [
    ...rosterSpecies(regulation).map(browsePokemon),
    ...browsePokemonNames(teams),
  ])
    names.set(pokemonId(name), name);
  return [...names.values()].sort();
}
