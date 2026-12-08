import type { BattleFormat } from './battle-format.ts';
import {
  NEAR_ALL,
  ROLLS,
  battleSpeed,
  strongestHit,
  weatherSetBy,
  type BattleSet,
  type BattleWeather,
  type Hit,
} from './battle-calc.ts';
import { resolveBattleForm } from './battle-forms.ts';
import {
  browsePokemon,
  pokemonId,
  voteWeights,
  type Member,
  type Team,
} from './catalog.ts';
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

export interface BenchmarkCell {
  kind: 'speed' | 'bulk' | 'power';
  label: string;
  pokemon?: string;
  lines: string[];
  tone: '' | 'warning' | 'error';
}

const range = (hit: Hit) => `${hit.min}–${hit.max}%`;
const toneOf = (hit: Hit): BenchmarkCell['tone'] =>
  hit.min >= 100 ? 'error' : hit.max >= 100 ? 'warning' : '';
const nearAll = ` · ${NEAR_ALL}/${ROLLS}`;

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
    const dealt = strongestHit(set, threat, format);
    if (!dealt) continue;
    if (dealt.koRolls >= NEAR_ALL) {
      if (!ohko || dealt.min < ohko.hit.min) ohko = { name, hit: dealt };
    } else if (dealt.min >= 50 && (!twoHko || dealt.min < twoHko.hit.min))
      twoHko = { name, hit: dealt };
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
          ],
          tone: '',
        }
      : { kind: 'power', label: 'OHKOs', lines: ['—'], tone: '' },
  ];
}

interface MatchupRow {
  member: Member;
  takes?: Hit;
  deals?: Hit;
  speed?: number;
  opposing?: number;
  order: 'faster' | 'slower' | 'tie' | null;
}

const hitLines = (hit: Hit) =>
  hit.priority > 0
    ? [hit.move, range(hit), 'priority']
    : [hit.move, range(hit)];

export function matchupCells(
  row: MatchupRow,
  trickRoom: boolean
): BenchmarkCell[] {
  const { order, takes, deals } = row;
  const speedLabel =
    order === 'tie'
      ? 'Speed tie'
      : order === 'slower'
        ? trickRoom
          ? 'Outslowed by'
          : 'Outsped by'
        : order === 'faster' && trickRoom
          ? 'Outslows'
          : 'Outspeeds';
  const hko = deals?.ko.match(/(\d+|O)HKO/);
  return [
    {
      kind: 'speed',
      label: speedLabel,
      lines: order ? [`${row.speed} vs ${row.opposing}`] : ['—'],
      tone: '',
    },
    takes
      ? {
          kind: 'bulk',
          label: takes.koRolls === ROLLS ? 'Falls to' : 'Survives',
          lines: [
            ...hitLines(takes),
            ...(takes.ko && takes.koRolls < ROLLS ? [takes.ko] : []),
          ],
          tone: toneOf(takes),
        }
      : { kind: 'bulk', label: 'Survives', lines: ['No damage'], tone: '' },
    deals
      ? {
          kind: 'power',
          label: hko ? `${hko[1]}HKOs` : 'Hits',
          lines: [
            ...hitLines(deals),
            ...(deals.ko && !deals.ko.startsWith('guaranteed')
              ? [deals.ko]
              : []),
          ],
          tone: toneOf(deals),
        }
      : {
          kind: 'power',
          label: 'OHKOs',
          lines: ['No damaging move'],
          tone: '',
        },
  ];
}

export interface MatchupConditions {
  tailwind: boolean;
  theirTailwind: boolean;
  trickRoom: boolean;
  weather: BattleWeather | null;
}

interface ConditionOptions {
  tailwind: string | null;
  theirTailwind: boolean;
  trickRoom: boolean;
  weathers: { weather: BattleWeather; by: string }[];
}

export function conditionOptions(
  members: readonly Member[],
  opponent: Member
): ConditionOptions {
  const setter = members.find((member) => member.moves.includes('Tailwind'));
  const weathers: ConditionOptions['weathers'] = [];
  for (const set of [...members, opponent]) {
    const weather = weatherSetBy(set);
    if (weather && !weathers.some((entry) => entry.weather === weather))
      weathers.push({ weather, by: resolveBattleForm(set).pokemon });
  }
  return {
    tailwind: setter ? resolveBattleForm(setter).pokemon : null,
    theirTailwind: opponent.moves.includes('Tailwind'),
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
  conditions: MatchupConditions = {
    tailwind: false,
    theirTailwind: false,
    trickRoom: false,
    weather: null,
  }
): MatchupRow[] {
  const weather = conditions.weather ?? undefined;
  const opposing = battleSpeed(opponent, {
    weather,
    tailwind: conditions.theirTailwind,
  });
  const [first, second] = conditions.trickRoom
    ? (['slower', 'faster'] as const)
    : (['faster', 'slower'] as const);
  return members.map((member) => {
    const speed = battleSpeed(member, {
      weather,
      tailwind: conditions.tailwind,
    });
    return {
      member,
      takes: strongestHit(opponent, member, format, weather),
      deals: strongestHit(member, opponent, format, weather),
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
