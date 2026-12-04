import { Generations } from '@smogon/calc/dist/data/index.js';
import type {
  AbilityName,
  ID,
  StatID,
} from '@smogon/calc/dist/data/interface.js';
import { Stats } from '@smogon/calc/dist/stats.js';
import {
  browsePokemon,
  megaStoneTargets,
  normalize,
  type Member,
  type Team,
} from './catalog.ts';
import type { ChampionsStat } from './paste.ts';
import rosterD from '../../scripts/data/champions-m-d.json' with { type: 'json' };

const generation = Generations.get(0);
// ponytail: @smogon/calc 0.12.0 Champions data stops at M-C; delete these M-D fallbacks when a release includes them.
const latest = Generations.get(9);
const addedSpecies = new Set([
  ...Object.values(rosterD.pokemon).flat(),
  ...Object.keys(rosterD.megas),
]);
const addedMegaAbilities: Record<string, string> = {
  heatranmega: 'Water Compaction',
  tatsugiricurlymega: 'Special Order',
  tatsugiridroopymega: 'Special Order',
  tatsugiristretchymega: 'Special Order',
};
const addedItems = [
  'choiceband',
  'choicespecs',
  'assaultvest',
  'toxicorb',
  'flameorb',
  'weaknesspolicy',
  'adrenalineorb',
  'mirrorherb',
  'latiasite',
  'latiosite',
  'heatranite',
  'tatsugirinite',
];
const aliases: Record<string, string> = {
  aegislash: 'Aegislash-Shield',
  floetteeternalmega: 'Floette-Mega',
  meowsticmega: 'Meowstic-M-Mega',
};

export const cosmeticForms: Record<string, string> = {
  tatsugiridroopy: 'tatsugiri',
  tatsugiristretchy: 'tatsugiri',
  sinistchamasterpiece: 'sinistcha',
  sinisteaantique: 'sinistea',
  polteageistantique: 'polteageist',
  poltchageistartisan: 'poltchageist',
  mausholdfour: 'maushold',
  vivillonfancy: 'vivillon',
  vivillonpokeball: 'vivillon',
};

export const browseForms = new Map([
  ['aegislashblade', 'Aegislash'],
  ['aegislashshield', 'Aegislash'],
  ['castformrainy', 'Castform'],
  ['castformsnowy', 'Castform'],
  ['castformsunny', 'Castform'],
  ['greninjabond', 'Greninja'],
  ['floetteeternal', 'Floette-Eternal'],
  ['floetteeternalmega', 'Floette-Eternal'],
  ['floettemega', 'Floette-Eternal'],
  ['mausholdfour', 'Maushold'],
  ['morpekohangry', 'Morpeko'],
  ['palafinhero', 'Palafin'],
  ['polteageistantique', 'Polteageist'],
  ['sinistchamasterpiece', 'Sinistcha'],
  ['tatsugiricurlymega', 'Tatsugiri'],
  ['tatsugiridroopy', 'Tatsugiri'],
  ['tatsugiridroopymega', 'Tatsugiri'],
  ['tatsugiristretchy', 'Tatsugiri'],
  ['tatsugiristretchymega', 'Tatsugiri'],
  ['vivillonfancy', 'Vivillon'],
]);

export function battleSpecies(name: string) {
  const id = normalize(aliases[normalize(name)] ?? name) as ID;
  const species =
    generation.species.get(id) ??
    (addedSpecies.has(id) ? latest.species.get(id) : undefined);
  const ability = addedMegaAbilities[id];
  return species && ability
    ? { ...species, abilities: { 0: ability as AbilityName } }
    : species;
}

export const championsItem = (id: string) =>
  generation.items.get(id as ID) ??
  (addedItems.includes(id) ? latest.items.get(id as ID) : undefined);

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
  const id = normalize(move) as ID;
  const own = generation.moves.get(id);
  const fallback = latest.moves.get(id);
  const category = own?.category ?? fallback?.category;
  if (!category) return '';
  const power = (own ?? fallback)?.basePower;
  return category === 'Status' || !power ? category : `${category} · ${power}`;
}

export const championsItems = [
  ...generation.items,
  ...addedItems.flatMap((id) => latest.items.get(id as ID) ?? []),
];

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
  const explicitMega = /-Mega(?:-[XYZ])?$/i.test(saved.name);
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
  const isMega = /-Mega(?:-[XYZ])?$/i.test(selected.name);
  const storedAbility =
    member.ability && member.ability !== '---' ? member.ability : null;
  const ability = isMega ? selected.abilities?.[0] || null : storedAbility;
  return { pokemon: selected.name, ability, error: null };
}

export const browsePokemonNames = (
  teams: readonly Pick<Team, 'members'>[]
): string[] =>
  [
    ...new Set(
      teams.flatMap((team) =>
        team.members.map((member) => browsePokemon(member.pokemon))
      )
    ),
  ].sort();
