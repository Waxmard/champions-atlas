import { normalize, type Member, type Team } from './catalog.ts';
import { battleSpecies, resolveBattleForm } from './battle-forms.ts';
import {
  canonicalNature,
  CHAMPIONS_STATS,
  formatChampionsSpread,
  inferredNature,
  isCompleteSpread,
  NATURES,
  parseChampionsSpread,
  standardSpread,
  type ChampionsSpread,
  type ChampionsStat,
} from './paste.ts';
import { ladderSpreadShares, type LadderSpreads } from './ladder.ts';
import { isMegaSpecies, lookAlikeId } from './pokemon-names.ts';
import { fallsBackTo } from './rosters.ts';
import { weightedSets } from './set-stats.ts';
import { sourceTeamFit } from './swap-suggestions.ts';

const sameStats: Record<string, string> = {
  tatsugiridroopymega: 'tatsugiricurlymega',
  tatsugiristretchymega: 'tatsugiricurlymega',
};

const spreadSpecies = (pokemon: string) => {
  const id = lookAlikeId(normalize(pokemon));
  return sameStats[id] ?? id;
};

interface CatalogSpreadOption {
  spread: string;
  nature: string;
  currentCount: number;
  weight: number;
  totalCount: number;
  items: Set<string>;
  sources: Team[];
}

interface CatalogSpreadSuggestion {
  spread: string;
  nature: string;
  currentCount: number;
  totalCount: number;
}

export interface SpreadSuggestion {
  spread: string;
  nature: string;
  original?: true;
  inferred?: true;
  inGame?: true;
  favorite?: true;
}

export function originalSpreadSuggestion(
  self: Member,
  original: Member
): SpreadSuggestion | undefined {
  const form = resolveBattleForm(self),
    originalForm = resolveBattleForm(original);
  if (form.error || originalForm.error || form.pokemon !== originalForm.pokemon)
    return;
  const spread = parseChampionsSpread(original.spread);
  const nature = canonicalNature(self.nature);
  const originalNature = canonicalNature(original.nature);
  if (!isCompleteSpread(spread) || !nature || originalNature !== nature) return;
  return { spread: formatChampionsSpread(spread), nature, original: true };
}

export function sameItemFirst(self: Member, members: Member[]): Member[] {
  const item = normalize(self.item ?? '');
  if (!item) return members;
  const matches = (member: Member) =>
    Number(normalize(member.item ?? '') === item);
  return [...members].sort((a, b) => matches(b) - matches(a));
}

export function standardSpreadSuggestion(
  self: Member
): SpreadSuggestion | undefined {
  const nature = canonicalNature(self.nature);
  const form = resolveBattleForm(self);
  const base = form.error ? undefined : battleSpecies(form.pokemon)?.baseStats;
  if (!nature || !base) return;
  return { spread: standardSpread(nature, base), nature, inferred: true };
}

export function likelyNature(
  self: Member,
  teams: Team[],
  currentRegulation: string,
  ladder?: LadderSpreads
): string | undefined {
  const form = resolveBattleForm(self);
  if (form.error) return;
  const recorded = new Map<string, { weight: number; count: number }>();
  for (const option of spreadOptions(form.pokemon, teams, currentRegulation)) {
    const sum = recorded.get(option.nature) ?? { weight: 0, count: 0 };
    sum.weight += option.weight;
    sum.count += option.totalCount;
    recorded.set(option.nature, sum);
  }
  const [common] = [...recorded].sort(
    ([an, a], [bn, b]) =>
      b.weight - a.weight || b.count - a.count || an.localeCompare(bn)
  );
  if (common) return common[0];
  if (ladder && fallsBackTo(currentRegulation, ladder.regulation)) {
    let best: string | undefined;
    let bestShare = 0;
    for (const nature of NATURES) {
      const share = Object.values(
        ladderSpreadShares(ladder, form.pokemon, nature)
      ).reduce((sum, value) => sum + value, 0);
      if (share > bestShare) {
        best = nature;
        bestShare = share;
      }
    }
    if (best) return best;
  }
  const base = battleSpecies(form.pokemon)?.baseStats;
  return base && inferredNature(base);
}

const NOTABLE_EV_CHANGE = 3;
const isText = (value: string | false): value is string => value !== false;

export function spreadChanges(
  spread: string,
  current?: string | null
): string[] {
  const to = parseChampionsSpread(spread);
  if (!to) return [];
  const from = parseChampionsSpread(current ?? null);
  if (!isCompleteSpread(from))
    return [
      to.Atk + to.SpA >= 16 && 'Hits hard',
      to.Spe >= 16 && 'Fast',
      to.HP + to.Def + to.SpD >= 32 && 'Bulky',
    ].filter(isText);
  if (CHAMPIONS_STATS.every((stat) => to[stat] === from[stat])) return [];
  const delta = (...stats: ChampionsStat[]) =>
    stats.reduce((sum, stat) => sum + to[stat] - from[stat], 0);
  const power = delta('Atk', 'SpA');
  const speed = delta('Spe');
  const physical = delta('HP', 'Def');
  const special = delta('HP', 'SpD');
  const up = (value: number) => value >= NOTABLE_EV_CHANGE;
  const down = (value: number) => value <= -NOTABLE_EV_CHANGE;
  const changes = [
    up(power) && 'Hits harder',
    speed > 0 && 'Faster',
    up(physical) && up(special) && 'Bulkier',
    up(physical) && !up(special) && 'More physical bulk',
    up(special) && !up(physical) && 'More special bulk',
    down(power) && 'Less damage',
    speed < 0 && 'Slower',
    down(physical) && down(special) && 'Less bulk',
    down(physical) && !down(special) && 'Less physical bulk',
    down(special) && !down(physical) && 'Less special bulk',
  ].filter(isText);
  return changes.length ? changes : ['About the same'];
}

const spreadCache = new WeakMap<
  Team[],
  { regulation: string; bySpecies: Map<string, CatalogSpreadOption[]> }
>();

function spreadOptions(
  pokemon: string,
  teams: Team[],
  regulation: string
): CatalogSpreadOption[] {
  let cached = spreadCache.get(teams);
  if (!cached || cached.regulation !== regulation) {
    cached = { regulation, bySpecies: new Map() };
    spreadCache.set(teams, cached);
  }
  const species = spreadSpecies(pokemon);
  const known = cached.bySpecies.get(species);
  if (known) return known;
  const options = new Map<string, CatalogSpreadOption>();
  for (const set of weightedSets(pokemon, teams, regulation, (member) => {
    const form = resolveBattleForm(member);
    return (
      !form.error &&
      spreadSpecies(form.pokemon) === species &&
      isCompleteSpread(parseChampionsSpread(member.spread)) &&
      !!canonicalNature(member.nature)
    );
  })) {
    const values = parseChampionsSpread(set.member.spread) as ChampionsSpread;
    const nature = canonicalNature(set.member.nature) as string;
    const item = normalize(set.member.item ?? '');
    const spread = formatChampionsSpread(values);
    const key = `${normalize(nature)}|${normalize(spread)}`;
    let option = options.get(key);
    if (!option) {
      option = {
        spread,
        nature,
        currentCount: 0,
        weight: 0,
        totalCount: 0,
        items: new Set(),
        sources: [],
      };
      options.set(key, option);
    }
    option.totalCount++;
    if (set.regulation === regulation) option.currentCount++;
    option.weight += set.weight;
    option.sources.push(set.team);
    if (item) option.items.add(item);
  }
  const list = [...options.values()];
  cached.bySpecies.set(species, list);
  return list;
}

const NEAR_COPY_SHARED = 4;

interface RankedSpread extends CatalogSpreadSuggestion {
  hasItem: boolean;
  near: number;
  popularity: number;
}

export function catalogSpreadSuggestions(
  self: Member,
  teams: Team[],
  currentRegulation: string,
  limit = 5,
  teammates: Member[] = [],
  ladder?: LadderSpreads,
  anyNature = false
): CatalogSpreadSuggestion[] {
  const nature = canonicalNature(self.nature);
  if (limit <= 0 || (!nature && !anyNature)) return [];
  const form = resolveBattleForm(self);
  if (form.error) return [];
  const options = spreadOptions(form.pokemon, teams, currentRegulation);
  const sameNature = (row: { nature: string }) => row.nature === nature;
  const matching = options.filter(sameNature);
  const eligible = anyNature ? options : matching;
  const ladderWeight =
    ladder && fallsBackTo(currentRegulation, ladder.regulation) ? 1 : 0;
  const shares =
    nature && ladderWeight
      ? ladderSpreadShares(ladder, form.pokemon, nature)
      : {};
  const nearCache = new Map<Team, number>();
  const nearFor = (team: Team) => {
    let near = nearCache.get(team);
    if (near === undefined) {
      const { shared } = sourceTeamFit(team, teammates);
      near = shared >= NEAR_COPY_SHARED ? shared : 0;
      nearCache.set(team, near);
    }
    return near;
  };
  const itemKey = isMegaSpecies(form.pokemon) ? '' : normalize(self.item ?? '');
  const totalWeight = options.reduce((sum, option) => sum + option.weight, 0);
  const ranked: RankedSpread[] = eligible.map((option) => ({
    spread: option.spread,
    nature: option.nature,
    currentCount: option.currentCount,
    totalCount: option.totalCount,
    hasItem: option.items.has(itemKey),
    near: Math.max(...option.sources.map(nearFor)),
    popularity:
      option.weight / totalWeight +
      (sameNature(option) ? (shares[option.spread] ?? 0) : 0),
  }));
  const recorded = new Set(matching.map((option) => option.spread));
  if (nature)
    for (const [spread, popularity] of Object.entries(shares))
      if (!recorded.has(spread))
        ranked.push({
          spread,
          nature,
          currentCount: 0,
          totalCount: 0,
          hasItem: false,
          near: 0,
          popularity,
        });
  const otherNature = (row: RankedSpread) =>
    Number(!!nature && !sameNature(row));
  return ranked
    .sort(
      (a, b) =>
        otherNature(a) - otherNature(b) ||
        Number(b.hasItem) - Number(a.hasItem) ||
        b.near - a.near ||
        b.popularity - a.popularity ||
        a.spread.localeCompare(b.spread)
    )
    .slice(0, limit)
    .map(({ spread, nature, currentCount, totalCount }) => ({
      spread,
      nature,
      currentCount,
      totalCount,
    }));
}
