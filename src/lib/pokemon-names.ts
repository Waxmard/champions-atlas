import { battleSpecies, championsItems } from './battle-forms.ts';
import { normalize, type Team } from './catalog.ts';

const megaSuffix = /[- ]mega(?:[- ][xyz])?$/i;

const lookAlikes: Record<string, string> = {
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

const browseForms = new Map([
  ['aegislashblade', 'Aegislash'],
  ['aegislashshield', 'Aegislash'],
  ['castformrainy', 'Castform'],
  ['castformsnowy', 'Castform'],
  ['castformsunny', 'Castform'],
  ['greninjabond', 'Greninja'],
  ['floetteeternal', 'Floette-Eternal'],
  ['mausholdfour', 'Maushold'],
  ['morpekohangry', 'Morpeko'],
  ['palafinhero', 'Palafin'],
  ['polteageistantique', 'Polteageist'],
  ['sinistchamasterpiece', 'Sinistcha'],
  ['tatsugiridroopy', 'Tatsugiri'],
  ['tatsugiristretchy', 'Tatsugiri'],
  ['vivillonfancy', 'Vivillon'],
]);

let megaHolders: Map<string, string> | undefined;
const ids = new Map<string, string>();

export function isMegaSpecies(name: string): boolean {
  return megaSuffix.test(name.trim());
}

export const megaTitle = (name: string): string =>
  name.trim().replace(/[- ]mega([- ][xyz])?$/i, '$1');

export function formId(name: string): string {
  return normalize(battleSpecies(name)?.name ?? name);
}

export function lookAlikeId(id: string): string {
  return lookAlikes[id] ?? id;
}

export function baseForm(name: string): string {
  if (!megaHolders) {
    megaHolders = new Map();
    for (const item of championsItems)
      for (const [base, mega] of Object.entries(item.megaStone ?? {}))
        megaHolders.set(normalize(mega), base);
  }
  return megaHolders.get(formId(name)) ?? name.replace(megaSuffix, '');
}

const tatsugiriForms = [
  ['Curly', 'Tatsugiri', 'Tatsugiri-Curly-Mega'],
  ['Droopy', 'Tatsugiri-Droopy', 'Tatsugiri-Droopy-Mega'],
  ['Stretchy', 'Tatsugiri-Stretchy', 'Tatsugiri-Stretchy-Mega'],
] as const;

export interface FormChoice {
  label: string;
  pokemon: string;
  selected: boolean;
}

export function formChoices(name: string): FormChoice[] {
  if (pokemonId(name) !== 'tatsugiri') return [];
  const mega = isMegaSpecies(name);
  const current = normalize(baseForm(name));
  return tatsugiriForms.map(([label, base, megaName]) => ({
    label,
    pokemon: mega ? megaName : base,
    selected: normalize(base) === current,
  }));
}

export function browsePokemon(name: string): string {
  const base = baseForm(name);
  return browseForms.get(normalize(base)) ?? base;
}

export function pokemonId(name: string): string {
  let id = ids.get(name);
  if (id === undefined) {
    id = lookAlikeId(normalize(browsePokemon(name)));
    ids.set(name, id);
  }
  return id;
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
