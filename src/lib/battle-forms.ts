import { Generations } from '@smogon/calc/dist/data/index.js';
import type { ID, StatID } from '@smogon/calc/dist/data/interface.js';
import { Stats } from '@smogon/calc/dist/stats.js';
import { megaStoneTargets, normalize, type Member } from './catalog.ts';
import type { ChampionsStat } from './paste.ts';
import { isMegaSpecies } from './pokemon-names.ts';

// ponytail: @smogon/calc is a build of smogon/damage-calc e47f4745 in vendor/ (Champions M-D); switch package.json to the npm release once one includes M-D and delete vendor/.
const generation = Generations.get(0);
const aliases: Record<string, string> = {
  aegislash: 'Aegislash-Shield',
  floetteeternalmega: 'Floette-Mega',
  meowsticmega: 'Meowstic-M-Mega',
};

export function battleSpecies(name: string) {
  return generation.species.get(
    normalize(aliases[normalize(name)] ?? name) as ID
  );
}

export const championsItem = (id: string) => generation.items.get(id as ID);

export function championsStat(
  pokemon: string,
  stat: ChampionsStat,
  points: number,
  nature: string | null
): number | null {
  const id = stat.toLowerCase() as StatID;
  const base = battleSpecies(pokemon)?.baseStats[id];
  return base === undefined
    ? null
    : Stats.calcStatChampions(
        generation.natures,
        id,
        base,
        points,
        nature ?? undefined
      );
}

export function moveSummary(move: string): string {
  const own = generation.moves.get(normalize(move) as ID);
  if (!own) return '';
  const category = own.category ?? 'Status';
  return category === 'Status' || !own.basePower
    ? category
    : `${category} · ${own.basePower}`;
}

export const championsItems = [...generation.items];

type BattleForm = {
  pokemon: string;
  ability: string | null;
  error: string | null;
};

export function resolveBattleForm(
  member: Pick<Member, 'pokemon' | 'item' | 'ability'>
): BattleForm {
  const saved = battleSpecies(member.pokemon);
  if (!saved)
    return {
      pokemon: member.pokemon,
      ability: member.ability,
      error: `Unknown battle species: ${member.pokemon}`,
    };
  const stone = member.item ? megaStoneTargets(member.item) : undefined;
  let matchedMega: string | undefined;
  if (stone) {
    for (const [base, mega] of Object.entries(stone)) {
      if (
        normalize(base) === normalize(saved.name) ||
        normalize(mega) === normalize(saved.name)
      ) {
        matchedMega = mega;
        break;
      }
    }
  }
  const explicitMega = isMegaSpecies(saved.name);
  if (explicitMega && stone && !matchedMega)
    return {
      pokemon: saved.name,
      ability: null,
      error: `Mega Stone conflicts with ${saved.name}`,
    };
  const selected = battleSpecies(matchedMega ?? saved.name);
  if (!selected)
    return {
      pokemon: saved.name,
      ability: null,
      error: 'Battle form is unavailable',
    };
  const isMega = isMegaSpecies(selected.name);
  const storedAbility =
    member.ability && member.ability !== '---' ? member.ability : null;
  const ability = isMega ? selected.abilities?.[0] || null : storedAbility;
  return { pokemon: selected.name, ability, error: null };
}
