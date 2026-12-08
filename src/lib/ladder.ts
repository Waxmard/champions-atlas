import { battleSpecies } from './battle-forms.ts';
import { basePokemon, isMegaSpecies, normalize } from './catalog.ts';
import { speciesId } from './pokemon-names.ts';
import type { BattleFormat } from './battle-format.ts';
import { rosterCovers } from './rosters.ts';
import doubles from './data/ladder-partners.json' with { type: 'json' };
import singles from './data/ladder-partners-singles.json' with { type: 'json' };
import tournamentUsage from './data/usage-pikalytics.json' with { type: 'json' };

export type LadderShares = Record<string, Record<string, number> | undefined>;

export interface LadderSpreads {
  regulation: string;
  spreads: Record<string, Record<string, Record<string, number>> | undefined>;
}

type Shares = Record<string, number>;

export interface UsageRow {
  items: Shares;
  abilities: Shares;
  moves: Shares;
}

type UsageTable = Record<string, UsageRow | undefined>;

export interface UsageSource {
  regulation: string;
  usage?: UsageTable;
}

export function usageKey(name: string): string {
  const species = battleSpecies(name);
  return basePokemon(
    species && isMegaSpecies(species.name) && species.baseSpecies
      ? species.baseSpecies
      : (species?.name ?? name)
  );
}

export type LadderData = LadderSpreads & {
  partners: LadderShares;
  usage?: UsageTable;
};

export const bundledLadder: Record<BattleFormat, LadderData> = {
  doubles,
  singles,
};

export const bundledTournamentUsage: UsageSource = tournamentUsage;

export function usageRows(
  regulation: string,
  pokemon: string,
  sources: readonly (UsageSource | undefined)[]
): UsageRow[] {
  const key = usageKey(pokemon);
  return sources.flatMap((source) => {
    const row =
      source?.regulation === regulation
        ? (source.usage?.[key] ?? source.usage?.[speciesId(pokemon)])
        : undefined;
    return row ? [row] : [];
  });
}

export const ladderShares = (
  regulation: string,
  data: LadderData
): LadderShares | undefined =>
  rosterCovers(regulation, data.regulation) ? data.partners : undefined;

const speciesKey = (name: string) =>
  normalize(battleSpecies(name)?.baseSpecies ?? name);

export function ladderScore(
  shares: LadderShares | undefined,
  form: string,
  teammates: readonly string[]
): number {
  if (!shares || !teammates.length) return 0;
  let sum = 0;
  for (const name of teammates) {
    const key = normalize(name);
    const row = shares[key] ?? shares[speciesKey(name)] ?? shares[`${key}mega`];
    sum += row?.[normalize(form)] ?? row?.[speciesKey(form)] ?? 0;
  }
  return sum / teammates.length;
}

const STAT_IDS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;

export function ladderSpreadShares(
  ladder: LadderSpreads | undefined,
  form: string,
  nature: string
): Record<string, number> {
  const species = battleSpecies(form);
  const base = species?.baseSpecies && battleSpecies(species.baseSpecies);
  const row =
    ladder?.spreads[normalize(form)] ??
    (species &&
    base &&
    STAT_IDS.every((stat) => species.baseStats[stat] === base.baseStats[stat])
      ? ladder?.spreads[normalize(base.name)]
      : undefined);
  return row?.[nature] ?? {};
}
