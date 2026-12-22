import { battleSpecies, championsItems } from './battle-forms.ts';
import { normalize, type Member } from './catalog.ts';
import { formId, pokemonId } from './pokemon-names.ts';
import movepools from './data/movepools.json' with { type: 'json' };
import { memberSetSignature } from './spread-provenance.ts';

const table = movepools as {
  moves: Record<string, string[]>;
  abilities: Record<string, string[]>;
  text: Record<'ability' | 'item' | 'move', Record<string, string>>;
};

function lookup(record: Record<string, string[]>, pokemon: string): string[] {
  return record[formId(pokemon)] ?? record[pokemonId(pokemon)] ?? [];
}

export const movepoolFor = (pokemon: string) => lookup(table.moves, pokemon);

export const abilitiesFor = (pokemon: string) =>
  lookup(table.abilities, pokemon);

export const effectText = (kind: keyof typeof table.text, name: string) =>
  table.text[kind][normalize(name)] ?? '';

const megaAbilities = new Map<string, Set<string>>();
for (const item of championsItems)
  for (const [base, mega] of Object.entries(item.megaStone ?? {})) {
    const ability = battleSpecies(mega)?.abilities?.[0];
    if (!ability) continue;
    const key = pokemonId(base);
    megaAbilities.set(
      key,
      (megaAbilities.get(key) ?? new Set()).add(normalize(ability))
    );
  }

function preMegaAbility(
  pokemon: string,
  ability: string | null
): string | null {
  if (!ability) return ability;
  const key = normalize(ability);
  if (!megaAbilities.get(pokemonId(pokemon))?.has(key)) return ability;
  const legal = abilitiesFor(pokemon);
  if (!legal.length || legal.some((name) => normalize(name) === key))
    return ability;
  return legal.length === 1 ? legal[0] : null;
}

export function withPreMegaAbility(member: Member): Member {
  if (!megaAbilities.has(pokemonId(member.pokemon))) return member;
  const ability = preMegaAbility(member.pokemon, member.ability);
  const set = member.set
    ?.split('\n')
    .flatMap((line) => {
      const text = line.trim();
      if (!text.startsWith('Ability: ')) return [line];
      const kept = preMegaAbility(member.pokemon, text.slice(9));
      return kept === text.slice(9) ? [line] : kept ? [`Ability: ${kept}`] : [];
    })
    .join('\n');
  if (ability === member.ability && set === member.set) return member;
  const next: Member = {
    ...member,
    ability,
    ...(set === undefined ? {} : { set }),
  };
  const source = member.spreadSource;
  if (source && source.appliedSignature === memberSetSignature(member))
    next.spreadSource = {
      ...source,
      appliedSignature: memberSetSignature(next) ?? '',
    };
  return next;
}

export function championsItemsFor(pokemon: string): string[] {
  const saved = battleSpecies(pokemon);
  if (!saved) return [];
  const savedKey = normalize(saved.name);
  const items: string[] = [];
  for (const item of championsItems) {
    if (
      !item.megaStone ||
      Object.entries(item.megaStone).some(
        ([base, mega]) =>
          normalize(base) === savedKey || normalize(mega) === savedKey
      )
    ) {
      items.push(item.name);
    }
  }
  return items.sort((a, b) => a.localeCompare(b));
}
