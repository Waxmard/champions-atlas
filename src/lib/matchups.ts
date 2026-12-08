import type { BattleFormat } from './battle-format.ts';
import {
  NEAR_ALL,
  ROLLS,
  battleSpeed,
  hit,
  strongestHit,
  type BattleSet,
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
import { commonSet } from './swap-suggestions.ts';

const THREATS = 20;

const threatCache = new WeakMap<
  Team[],
  { regulation: string; sets: Member[] }
>();

export function threatSets(
  teams: Team[],
  regulation: string,
  ladder?: LadderShares
): Member[] {
  const cached = threatCache.get(teams);
  if (cached && cached.regulation === regulation) return cached.sets;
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
  // ponytail: one synchronous pass of 20 commonSet calls (about 0.4 s on a laptop, once per catalog); split it across timers if the first open stutters on the phone.
  const sets = [...shares]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, THREATS)
    .flatMap(([name]) => commonSet(name, teams, regulation, ladder) ?? []);
  threatCache.set(teams, { regulation, sets });
  return sets;
}

interface Benchmark {
  kind: 'speed' | 'bulk' | 'power';
  text: string;
}

export function benchmarks(
  set: BattleSet,
  threats: readonly Member[],
  format: BattleFormat
): Benchmark[] {
  if (resolveBattleForm(set).error) return [];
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
  const result: Benchmark[] = [];
  if (outspeeds)
    result.push({ kind: 'speed', text: `Outspeeds ${outspeeds.name}` });
  if (survives)
    result.push({
      kind: 'bulk',
      text: `Survives ${survives.name}'s ${survives.hit.move}${
        survives.hit.koRolls === 1 ? ` (${NEAR_ALL}/${ROLLS})` : ''
      }`,
    });
  if (ohko)
    result.push({
      kind: 'power',
      text: `OHKOs ${ohko.name} with ${ohko.hit.move}${
        ohko.hit.koRolls === NEAR_ALL ? ` (${NEAR_ALL}/${ROLLS})` : ''
      }`,
    });
  else if (twoHko)
    result.push({
      kind: 'power',
      text: `2HKOs ${twoHko.name} with ${twoHko.hit.move}`,
    });
  return result;
}

interface MatchupRow {
  member: Member;
  takes?: Hit;
  deals?: Hit;
  order: 'faster' | 'slower' | 'tie' | null;
}

export function matchupRows(
  members: readonly Member[],
  opponent: Member,
  move: string | null,
  format: BattleFormat
): MatchupRow[] {
  const opposing = battleSpeed(opponent);
  return members.map((member) => {
    const speed = battleSpeed(member);
    return {
      member,
      takes: move
        ? hit(opponent, member, move, format)
        : strongestHit(opponent, member, format),
      deals: strongestHit(member, opponent, format),
      order:
        speed === undefined || opposing === undefined
          ? null
          : speed > opposing
            ? 'faster'
            : speed < opposing
              ? 'slower'
              : 'tie',
    };
  });
}
