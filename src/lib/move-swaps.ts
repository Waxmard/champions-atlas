import { basePokemon, normalize, type Team } from './catalog.ts';

export function moveSwapSlots(
  pokemon: string,
  current: readonly string[],
  incoming: readonly string[],
  teams: readonly Team[]
): number[] {
  const empty = current.findIndex((move) => !move.trim());
  if (empty >= 0) return incoming.map(() => empty);
  const base = basePokemon(pokemon);
  const sets = teams.flatMap((team) =>
    team.members
      .filter((member) => basePokemon(member.pokemon) === base)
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
