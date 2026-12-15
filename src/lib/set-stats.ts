import { voteWeights, type Member, type Team } from './catalog.ts';
import { browsePokemon, pokemonId } from './pokemon-names.ts';
import { resolveBattleForm } from './battle-forms.ts';
import { isRosterLegal, withRegulationFallback } from './rosters.ts';

export interface WeightedSet {
  team: Team;
  member: Member;
  regulation: string;
  weight: number;
}

type Entry = Omit<WeightedSet, 'weight'>;

const statsCache = new WeakMap<
  readonly Team[],
  {
    regulation: string;
    weight: (team: Team) => number;
    bySpecies: Map<string, Entry[]>;
    names: Map<string, string>;
  }
>();

function stats(teams: readonly Team[], regulation: string) {
  const cached = statsCache.get(teams);
  if (cached && cached.regulation === regulation) return cached;
  const evidence = teams.filter((team) => team.regulation !== 'Unknown');
  const bySpecies = new Map<string, Entry[]>();
  const names = new Map<string, string>();
  for (const team of evidence)
    for (const member of team.members) {
      const key = pokemonId(member.pokemon);
      const entries = bySpecies.get(key);
      const entry = { team, member, regulation: team.regulation };
      if (entries) entries.push(entry);
      else {
        bySpecies.set(key, [entry]);
        names.set(key, browsePokemon(member.pokemon));
      }
    }
  const built = {
    regulation,
    weight: voteWeights(evidence, regulation),
    bySpecies,
    names,
  };
  statsCache.set(teams, built);
  return built;
}

export function weightedSets(
  pokemon: string,
  teams: readonly Team[],
  regulation: string,
  keep?: (member: Member, team: Team) => boolean
): WeightedSet[] {
  const { weight, bySpecies } = stats(teams, regulation);
  const entries = bySpecies.get(pokemonId(pokemon)) ?? [];
  return withRegulationFallback(
    keep ? entries.filter(({ member, team }) => keep(member, team)) : entries,
    regulation
  ).map(({ entry, weight: share }) => ({
    ...entry,
    weight: weight(entry.team) * share,
  }));
}

export const legalIn =
  (regulation: string) =>
  (member: Member, team: Team): boolean => {
    const form = resolveBattleForm(member);
    return (
      !form.error &&
      (team.regulation === regulation ||
        isRosterLegal(form.pokemon, regulation))
    );
  };

export const speciesNames = (
  teams: readonly Team[],
  regulation: string
): string[] => [...stats(teams, regulation).names.values()];
