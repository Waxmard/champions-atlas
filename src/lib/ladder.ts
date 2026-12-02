import { battleSpecies } from './battle-forms.ts';
import { normalize } from './catalog.ts';
import type { BattleFormat } from './battle-format.ts';
import { rosterCovers } from './rosters.ts';
import doubles from './data/ladder-partners.json' with { type: 'json' };
import singles from './data/ladder-partners-singles.json' with { type: 'json' };

export type LadderShares = Record<string, Record<string, number> | undefined>;

export const ladderShares = (
  regulation: string,
  format: BattleFormat
): LadderShares | undefined => {
  const data = format === 'singles' ? singles : doubles;
  return rosterCovers(regulation, data.regulation) ? data.partners : undefined;
};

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

export interface LadderSpreads {
  regulation: string;
  spreads: Record<string, Record<string, Record<string, number>> | undefined>;
}

export const ladderSpreads = (format: BattleFormat): LadderSpreads =>
  format === 'singles' ? singles : doubles;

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
