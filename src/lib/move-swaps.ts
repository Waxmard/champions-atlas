import { normalize, type Team } from './catalog.ts';
import { pokemonId } from './pokemon-names.ts';

export function moveSwapSlots(
  pokemon: string,
  current: readonly string[],
  incoming: readonly string[],
  teams: readonly Team[]
): number[] {
  const empty = current.findIndex((move) => !move.trim());
  if (empty >= 0) return incoming.map(() => empty);
  const base = pokemonId(pokemon);
  const sets = teams.flatMap((team) =>
    team.members
      .filter((member) => pokemonId(member.pokemon) === base)
      .map((member) => member.moves.map(normalize))
  );
  const keys = current.map(normalize);
  const usage = keys.map(
    (key) => sets.filter((set) => set.includes(key)).length
  );
  return incoming.map((move) => {
    const withMove = sets.filter((set) => set.includes(normalize(move)));
    const paired = keys.map(
      (key) => withMove.filter((set) => set.includes(key)).length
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
