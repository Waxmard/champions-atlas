import type { BattleFormat } from './battle-format.ts';
import {
  NEAR_ALL,
  ROLLS,
  battleSpeed,
  hits,
  strongestHit,
  weatherSetBy,
  type BattleSet,
  type BattleWeather,
  type Hit,
} from './battle-calc.ts';
import { resolveBattleForm } from './battle-forms.ts';
import { voteWeights, type Member, type Team } from './catalog.ts';
import { browsePokemon, pokemonId } from './pokemon-names.ts';
import type { LadderShares } from './ladder.ts';
import {
  catalogSpreadSuggestions,
  likelyNature,
  standardSpreadSuggestion,
} from './spread-suggestions.ts';
import { commonSet } from './swap-suggestions.ts';

const THREATS = 20;

const threatCache = new WeakMap<
  Team[],
  { regulation: string; sets: Member[] }
>();

export function opposingNames(teams: Team[], regulation: string): string[] {
  const weight = voteWeights(teams, regulation);
  const shares = new Map<string, number>();
  for (const team of teams) {
    if (team.regulation !== regulation) continue;
    const share = weight(team);
    for (const member of team.members) {
      const name = browsePokemon(member.pokemon);
      shares.set(name, (shares.get(name) ?? 0) + share);
    }
  }
  return [...shares]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
}

export function likelySet(
  name: string,
  teams: Team[],
  regulation: string,
  ladder?: LadderShares
): {
  member: Member;
  spreadNote: '' | 'most used spread' | 'inferred spread';
} | null {
  const set = commonSet(name, teams, regulation, ladder);
  if (!set) return null;
  if (set.spread) return { member: set, spreadNote: '' };
  const [recorded] = catalogSpreadSuggestions(
    set,
    teams,
    regulation,
    1,
    [],
    undefined,
    true
  );
  if (recorded)
    return {
      member: { ...set, nature: recorded.nature, spread: recorded.spread },
      spreadNote: 'most used spread',
    };
  const inferred = standardSpreadSuggestion(
    set.nature
      ? set
      : { ...set, nature: likelyNature(set, teams, regulation) ?? null }
  );
  return inferred
    ? {
        member: { ...set, nature: inferred.nature, spread: inferred.spread },
        spreadNote: 'inferred spread',
      }
    : { member: set, spreadNote: '' };
}

export function threatSets(
  teams: Team[],
  regulation: string,
  ladder?: LadderShares
): Member[] {
  const cached = threatCache.get(teams);
  if (cached && cached.regulation === regulation) return cached.sets;
  // ponytail: one synchronous pass of 20 likelySet calls (about 0.4 s on a laptop, once per catalog); split it across timers if the first open stutters on the phone.
  const sets = opposingNames(teams, regulation)
    .slice(0, THREATS)
    .flatMap(
      (name) => likelySet(name, teams, regulation, ladder)?.member ?? []
    );
  threatCache.set(teams, { regulation, sets });
  return sets;
}

interface BenchmarkCell {
  kind: 'speed' | 'bulk' | 'power';
  label: string;
  pokemon?: string;
  lines: string[];
  tone: '' | 'warning' | 'error';
}

export interface MatchupCell {
  kind: 'bulk' | 'power';
  label: string;
  outcome: string;
  move?: string;
  damage?: string;
  tags: string[];
  tone: '' | 'success' | 'warning' | 'error';
}

const range = (hit: Hit) => `${hit.min}–${hit.max}%`;
const toneOf = (hit: Hit): BenchmarkCell['tone'] =>
  hit.min >= 100 ? 'error' : hit.max >= 100 ? 'warning' : '';
const nearAll = ` · ${NEAR_ALL}/${ROLLS}`;

const hitsToKo = (hit: Hit) => {
  const found = hit.ko.match(/(\d+|O)HKO/);
  return found ? (found[1] === 'O' ? 1 : Number(found[1])) : Infinity;
};

const firstTurnOnly: Record<string, true> = {
  'Fake Out': true,
  'First Impression': true,
};
const repeatable = (hit: Hit, count: number) =>
  count === 1 || !firstTurnOnly[hit.move];

export function dealtHit(all: readonly Hit[]): Hit | undefined {
  const best = Math.min(
    ...all.map((hit) => {
      const count = hitsToKo(hit);
      return repeatable(hit, count) ? count : Infinity;
    })
  );
  if (best === Infinity)
    return all.reduce<Hit | undefined>(
      (top, hit) => (!top || hit.max > top.max ? hit : top),
      undefined
    );
  return all
    .filter((hit) => hitsToKo(hit) === best && repeatable(hit, best))
    .reduce((pick, hit) =>
      (best === 1 ? hit.max < pick.max : hit.max > pick.max) ? hit : pick
    );
}

const lowest = (found: Hit[]) =>
  found.reduce<Hit | undefined>(
    (low, hit) => (!low || hit.min < low.min ? hit : low),
    undefined
  );

export function benchmarks(
  set: BattleSet,
  threats: readonly Member[],
  format: BattleFormat
): BenchmarkCell[] {
  if (resolveBattleForm(set).error || !threats.length) return [];
  const own = pokemonId(set.pokemon);
  const speed = battleSpeed(set);
  let outspeeds: { name: string; speed: number } | undefined;
  let survives: { name: string; hit: Hit } | undefined;
  let ohko: { name: string; hit: Hit } | undefined;
  let twoHko: { name: string; hit: Hit } | undefined;
  for (const threat of threats) {
    if (pokemonId(threat.pokemon) === own) continue;
    const name = resolveBattleForm(threat).pokemon;
    const threatSpeed = battleSpeed(threat);
    if (
      speed !== undefined &&
      threatSpeed !== undefined &&
      threatSpeed < speed &&
      (!outspeeds || threatSpeed > outspeeds.speed)
    )
      outspeeds = { name, speed: threatSpeed };
    const taken = strongestHit(threat, set, format);
    if (
      taken &&
      taken.koRolls <= ROLLS - NEAR_ALL &&
      (!survives || taken.max > survives.hit.max)
    )
      survives = { name, hit: taken };
    const dealt = hits(set, threat, format);
    const one = lowest(dealt.filter((hit) => hit.koRolls >= NEAR_ALL));
    const two = dealt
      .filter((hit) => hit.min >= 50 && !firstTurnOnly[hit.move])
      .reduce<Hit | undefined>(
        (top, hit) => (!top || hit.max > top.max ? hit : top),
        undefined
      );
    if (one) {
      if (!ohko || one.min < ohko.hit.min) ohko = { name, hit: one };
    } else if (two && (!twoHko || two.min < twoHko.hit.min))
      twoHko = { name, hit: two };
  }
  const power = ohko ?? twoHko;
  return [
    outspeeds
      ? {
          kind: 'speed',
          label: 'Outspeeds',
          pokemon: outspeeds.name,
          lines: [`${speed} vs ${outspeeds.speed}`],
          tone: '',
        }
      : { kind: 'speed', label: 'Outspeeds', lines: ['—'], tone: '' },
    survives
      ? {
          kind: 'bulk',
          label: 'Survives',
          pokemon: survives.name,
          lines: [
            survives.hit.move,
            range(survives.hit) + (survives.hit.koRolls === 1 ? nearAll : ''),
            ...survives.hit.notes,
          ],
          tone: '',
        }
      : { kind: 'bulk', label: 'Survives', lines: ['—'], tone: '' },
    power
      ? {
          kind: 'power',
          label: ohko ? 'OHKOs' : '2HKOs',
          pokemon: power.name,
          lines: [
            power.hit.move,
            range(power.hit) +
              (ohko && ohko.hit.koRolls === NEAR_ALL ? nearAll : ''),
            ...power.hit.notes,
          ],
          tone: '',
        }
      : { kind: 'power', label: 'OHKOs', lines: ['—'], tone: '' },
  ];
}

export interface MatchupRow {
  member: Member;
  takes?: Hit;
  deals?: Hit;
  speed?: number;
  opposing?: number;
  order: 'faster' | 'slower' | 'tie' | null;
}

function damageCell(kind: 'bulk' | 'power', hit: Hit | undefined): MatchupCell {
  const bulk = kind === 'bulk';
  const label = bulk ? 'Takes' : 'Deals';
  if (!hit)
    return {
      kind,
      label,
      outcome: bulk ? 'No damage' : 'No damaging move',
      tags: [],
      tone: bulk ? 'success' : '',
    };
  const walled = hitsToKo(hit) > 2;
  return {
    kind,
    label,
    outcome: walled
      ? bulk
        ? 'Walls'
        : 'Walled'
      : hit.ko.charAt(0).toUpperCase() + hit.ko.slice(1),
    move: hit.move,
    damage: range(hit),
    tags: [
      ...hit.notes,
      ...(hit.priority > 0 ? ['Priority'] : []),
      ...(hit.weather ? [hit.weather] : []),
    ],
    tone: bulk
      ? walled
        ? 'success'
        : toneOf(hit)
      : hit.min >= 100
        ? 'success'
        : '',
  };
}

export function speedLabel(row: MatchupRow, trickRoom: boolean): string {
  const { order, speed = 0, opposing = 0 } = row;
  if (order === null) return 'Speed';
  if (order === 'tie') return 'Speed tie';
  if (trickRoom) return order === 'faster' ? 'Moves first' : 'Moves second';
  if (order === 'faster') return speed > opposing * 2 ? '2× faster' : 'Faster';
  return opposing > speed * 2 ? '2× slower' : 'Slower';
}

export function matchupCells(row: MatchupRow): MatchupCell[] {
  return [damageCell('bulk', row.takes), damageCell('power', row.deals)];
}

export interface MatchupConditions {
  trickRoom: boolean;
  weather: BattleWeather | null;
}

interface ConditionOptions {
  trickRoom: boolean;
  weathers: BattleWeather[];
}

export function conditionOptions(
  members: readonly Member[],
  opponent: Member
): ConditionOptions {
  const weathers: BattleWeather[] = [];
  for (const set of [...members, opponent]) {
    const weather = weatherSetBy(set);
    if (weather && !weathers.includes(weather)) weathers.push(weather);
  }
  return {
    trickRoom: [...members, opponent].some((set) =>
      set.moves.includes('Trick Room')
    ),
    weathers,
  };
}

export function matchupRows(
  members: readonly Member[],
  opponent: Member,
  format: BattleFormat,
  conditions: MatchupConditions = { trickRoom: false, weather: null }
): MatchupRow[] {
  const weather = conditions.weather ?? undefined;
  const opposing = battleSpeed(opponent, { weather });
  const [first, second] = conditions.trickRoom
    ? (['slower', 'faster'] as const)
    : (['faster', 'slower'] as const);
  return members.map((member) => {
    const speed = battleSpeed(member, { weather });
    return {
      member,
      takes: strongestHit(opponent, member, format, weather),
      deals: dealtHit(hits(member, opponent, format, weather)),
      speed,
      opposing,
      order:
        speed === undefined || opposing === undefined
          ? null
          : speed > opposing
            ? first
            : speed < opposing
              ? second
              : 'tie',
    };
  });
}

export function setMatchups(
  set: Member,
  threats: readonly Member[],
  format: BattleFormat
): { pokemon: string; row: MatchupRow }[] {
  if (resolveBattleForm(set).error) return [];
  const id = pokemonId(set.pokemon);
  return threats
    .filter((threat) => pokemonId(threat.pokemon) !== id)
    .map((threat) => ({
      pokemon: resolveBattleForm(threat).pokemon,
      row: matchupRows([set], threat, format)[0],
    }));
}
