import {
  compareTeams,
  normalize,
  voteWeights,
  type Member,
  type Team,
} from './catalog.ts';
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
import { fallsBackTo, withRegulationFallback } from './rosters.ts';
import { sourceTeamFit, type SourceTeamFit } from './swap-suggestions.ts';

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
  values: ChampionsSpread;
  currentCount: number;
  weight: number;
  totalCount: number;
  itemWeights: Map<string, number>;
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
  for (const option of catalogSpreadIndex(teams, currentRegulation).get(
    spreadSpecies(form.pokemon)
  ) ?? []) {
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

function catalogSpreadIndex(
  teams: Team[],
  regulation: string
): Map<string, CatalogSpreadOption[]> {
  const cached = spreadCache.get(teams);
  if (cached && cached.regulation === regulation) return cached.bySpecies;
  const entries = new Map<
    string,
    {
      regulation: string;
      team: Team;
      nature: string;
      values: ChampionsSpread;
      item: string;
    }[]
  >();
  for (const team of teams) {
    for (const member of team.members) {
      const values = parseChampionsSpread(member.spread);
      if (!isCompleteSpread(values)) continue;
      const nature = canonicalNature(member.nature);
      if (!nature) continue;
      const form = resolveBattleForm(member);
      if (form.error) continue;
      const species = spreadSpecies(form.pokemon);
      let list = entries.get(species);
      if (!list) {
        list = [];
        entries.set(species, list);
      }
      list.push({
        regulation: team.regulation,
        team,
        nature,
        values,
        item: normalize(member.item ?? ''),
      });
    }
  }
  const weight = voteWeights(teams, regulation);
  const indexed = new Map<string, CatalogSpreadOption[]>();
  for (const [species, list] of entries) {
    const options = new Map<string, CatalogSpreadOption>();
    for (const { entry, weight: fallbackWeight } of withRegulationFallback(
      list,
      regulation
    )) {
      const spread = formatChampionsSpread(entry.values);
      const key = `${normalize(entry.nature)}|${normalize(spread)}`;
      let option = options.get(key);
      if (!option) {
        option = {
          spread,
          nature: entry.nature,
          values: entry.values,
          currentCount: 0,
          weight: 0,
          totalCount: 0,
          itemWeights: new Map(),
          sources: [],
        };
        options.set(key, option);
      }
      const teamWeight = weight(entry.team) * fallbackWeight;
      option.totalCount++;
      if (entry.regulation === regulation) option.currentCount++;
      option.weight += teamWeight;
      option.sources.push(entry.team);
      if (entry.item)
        option.itemWeights.set(
          entry.item,
          (option.itemWeights.get(entry.item) ?? 0) + teamWeight
        );
    }
    indexed.set(species, [...options.values()]);
  }
  spreadCache.set(teams, { regulation, bySpecies: indexed });
  return indexed;
}

const NEAR_COPY_SHARED = 4;

interface RankedSpread {
  option: Pick<
    CatalogSpreadOption,
    'spread' | 'nature' | 'currentCount' | 'weight' | 'totalCount'
  >;
  source?: Team;
  fit: SourceTeamFit;
  near: number;
  itemWeight: number;
  ladderShare?: number;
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
  const options =
    catalogSpreadIndex(teams, currentRegulation).get(
      spreadSpecies(form.pokemon)
    ) ?? [];
  const sameNature = (row: { nature: string }) => row.nature === nature;
  const matching = options.filter(sameNature);
  const eligible = anyNature ? options : matching;
  const shares = nature ? ladderSpreadShares(ladder, form.pokemon, nature) : {};
  const ladderWeight =
    ladder && fallsBackTo(currentRegulation, ladder.regulation) ? 1 : 0;
  const fitCache = new Map<Team, SourceTeamFit>();
  const fitFor = (team: Team) => {
    const cached = fitCache.get(team);
    if (cached) return cached;
    const fit = sourceTeamFit(team, teammates);
    fitCache.set(team, fit);
    return fit;
  };
  const itemKey = isMegaSpecies(form.pokemon) ? '' : normalize(self.item ?? '');
  const ranked: RankedSpread[] = eligible.map((option) => {
    let source = option.sources[0];
    let fit = fitFor(source);
    for (let i = 1; i < option.sources.length; i++) {
      const candidate = option.sources[i];
      const candidateFit = fitFor(candidate);
      if (
        candidateFit.shared > fit.shared ||
        (candidateFit.shared === fit.shared &&
          (candidateFit.details > fit.details ||
            (candidateFit.details === fit.details &&
              compareTeams(candidate, source, currentRegulation) < 0)))
      ) {
        source = candidate;
        fit = candidateFit;
      }
    }
    return {
      option,
      source,
      fit,
      near: fit.shared >= NEAR_COPY_SHARED ? fit.shared : 0,
      itemWeight: option.itemWeights.get(itemKey) ?? 0,
      ladderShare: sameNature(option) ? shares[option.spread] : undefined,
    };
  });
  const recorded = new Set(matching.map((option) => option.spread));
  if (nature)
    for (const [spread, ladderShare] of Object.entries(shares))
      if (!recorded.has(spread))
        ranked.push({
          option: {
            spread,
            nature,
            currentCount: 0,
            weight: 0,
            totalCount: 0,
          },
          fit: { shared: 0, details: 0 },
          near: 0,
          itemWeight: 0,
          ladderShare,
        });
  const vote = (row: RankedSpread) => (row.ladderShare ?? 0) * ladderWeight;
  const otherNature = (row: RankedSpread) =>
    Number(!!nature && !sameNature(row.option));
  ranked.sort(
    (a, b) =>
      otherNature(a) - otherNature(b) ||
      b.near - a.near ||
      (a.near ? b.fit.details - a.fit.details : 0) ||
      b.itemWeight - a.itemWeight ||
      b.option.weight + vote(b) - (a.option.weight + vote(a)) ||
      b.fit.shared - a.fit.shared ||
      b.fit.details - a.fit.details ||
      (a.source && b.source
        ? compareTeams(
            a.source,
            b.source,
            currentRegulation,
            b.option.totalCount - a.option.totalCount
          )
        : Number(!a.source) - Number(!b.source)) ||
      (b.ladderShare ?? 0) - (a.ladderShare ?? 0) ||
      a.option.spread.localeCompare(b.option.spread)
  );
  return ranked.slice(0, limit).map(({ option }) => ({
    spread: option.spread,
    nature: option.nature,
    currentCount: option.currentCount,
    totalCount: option.totalCount,
  }));
}
