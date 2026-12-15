import { battleSpecies } from './battle-forms.ts';
import { formId, pokemonId } from './pokemon-names.ts';
import type { BattleFormat } from './battle-format.ts';
import { fallsBackTo, withRegulationFallback } from './rosters.ts';
import doubles from './data/ladder-partners.json' with { type: 'json' };
import singles from './data/ladder-partners-singles.json' with { type: 'json' };
import tournamentUsage from './data/usage-pikalytics.json' with { type: 'json' };

export type LadderShares = Record<string, Record<string, number> | undefined>;

export interface LadderSpreads {
  regulation: string;
  spreads: Record<string, Record<string, Record<string, number>> | undefined>;
}

type Shares = Record<string, number>;

export interface UsageBuild {
  share: number;
  item: string;
  ability: string;
  moves: string[];
}

export interface UsageRow {
  items: Shares;
  abilities: Shares;
  moves: Shares;
  builds?: UsageBuild[];
}

type UsageTable = Record<string, UsageRow | undefined>;

export interface UsageSource {
  regulation: string;
  usage?: UsageTable;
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
  const key = pokemonId(pokemon);
  return withRegulationFallback(
    sources.flatMap((source) => {
      const row = source?.usage?.[key];
      return row ? [{ regulation: source.regulation, row }] : [];
    }),
    regulation,
    1
  ).map(({ entry }) => entry.row);
}

export const ladderShares = (
  regulation: string,
  data: LadderData
): LadderShares | undefined =>
  fallsBackTo(regulation, data.regulation) ? data.partners : undefined;

export function ladderScore(
  shares: LadderShares | undefined,
  form: string,
  teammates: readonly string[]
): number {
  if (!shares || !teammates.length) return 0;
  let sum = 0;
  for (const name of teammates) {
    const key = formId(name);
    const row = shares[key] ?? shares[pokemonId(name)] ?? shares[`${key}mega`];
    sum += row?.[formId(form)] ?? row?.[pokemonId(form)] ?? 0;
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
    ladder?.spreads[formId(form)] ??
    (species &&
    base &&
    STAT_IDS.every((stat) => species.baseStats[stat] === base.baseStats[stat])
      ? ladder?.spreads[formId(base.name)]
      : undefined);
  return row?.[nature] ?? {};
}
