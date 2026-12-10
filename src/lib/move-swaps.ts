import { normalize, type Team } from './catalog.ts';
import { pokemonId } from './pokemon-names.ts';
import { withRegulationFallback } from './rosters.ts';

const setsOf = (
  pokemon: string,
  teams: readonly Team[],
  regulation: string
) => {
  const base = pokemonId(pokemon);
  return withRegulationFallback(
    teams.flatMap((team) =>
      team.members
        .filter((member) => pokemonId(member.pokemon) === base)
        .map((member) => ({
          regulation: team.regulation,
          moves: member.moves.map(normalize),
        }))
    ),
    regulation
  ).map(({ entry, weight }) => ({ moves: entry.moves, weight }));
};

const total = (sets: readonly { weight: number }[]) =>
  sets.reduce((sum, set) => sum + set.weight, 0);

export function moveSwapSlots(
  pokemon: string,
  current: readonly string[],
  incoming: readonly string[],
  teams: readonly Team[],
  regulation: string
): number[] {
  const empty = current.findIndex((move) => !move.trim());
  if (empty >= 0) return incoming.map(() => empty);
  const sets = setsOf(pokemon, teams, regulation);
  const keys = current.map(normalize);
  const usage = keys.map((key) =>
    total(sets.filter((set) => set.moves.includes(key)))
  );
  return incoming.map((move) => {
    const withMove = sets.filter((set) => set.moves.includes(normalize(move)));
    const paired = keys.map((key) =>
      total(withMove.filter((set) => set.moves.includes(key)))
    );
    let slot = 0;
    for (let index = 1; index < keys.length; index++)
      if (
        paired[index] < paired[slot] ||
        (paired[index] === paired[slot] && usage[index] <= usage[slot])
      )
        slot = index;
    return slot;
  });
}

export function topMoveSwaps(
  pokemon: string,
  current: readonly string[],
  ranked: readonly string[],
  teams: readonly Team[],
  regulation: string
): string[] {
  const pool = ranked.slice(0, current.length * 2);
  const picks = current.map(() => '');
  const spare: string[] = [];
  moveSwapSlots(pokemon, current, pool, teams, regulation).forEach(
    (slot, index) => {
      if (picks[slot]) spare.push(pool[index]);
      else picks[slot] = pool[index];
    }
  );
  return picks.map((pick) => pick || spare.shift() || '');
}

export function moveShares(
  pokemon: string,
  moves: readonly string[],
  teams: readonly Team[],
  regulation: string
): number[] {
  const sets = setsOf(pokemon, teams, regulation);
  return moves.map((move) => {
    const key = normalize(move);
    return key && sets.length
      ? total(sets.filter((set) => set.moves.includes(key))) / total(sets)
      : 0;
  });
}

export function swapKeeper() {
  let last: { moves: string[]; swaps: string[] } | null = null;
  return (
    moves: readonly string[],
    fresh: readonly string[],
    ranked: readonly string[]
  ): string[] => {
    const held = new Set(moves.map(normalize).filter(Boolean));
    const free = (name: string | undefined, taken: readonly string[]) =>
      !!name &&
      !held.has(normalize(name)) &&
      !taken.some((other) => normalize(other) === normalize(name));
    const swaps: string[] = [];
    moves.forEach((move, index) => {
      const was = last?.moves[index] ?? '';
      const kept =
        was && normalize(was) !== normalize(move)
          ? was
          : (last?.swaps[index] ?? '');
      swaps[index] = free(kept, swaps) ? kept : '';
    });
    moves.forEach((_, index) => {
      if (!swaps[index])
        swaps[index] =
          [fresh[index], ...ranked].find((name) => free(name, swaps)) ?? '';
    });
    last = { moves: [...moves], swaps };
    return swaps;
  };
}
