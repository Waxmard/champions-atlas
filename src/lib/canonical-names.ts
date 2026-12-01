import { Generations } from '@smogon/calc/dist/data/index.js';
import type { ID } from '@smogon/calc/dist/data/interface.js';
import { normalize } from './catalog.ts';

type NameKind = 'item' | 'ability' | 'move';

const generation = Generations.get(9);

const lookup: Record<NameKind, (id: ID) => string | undefined> = {
  item: (id) => generation.items.get(id)?.name,
  ability: (id) => generation.abilities.get(id)?.name,
  move: (id) => generation.moves.get(id)?.name,
};

export function knownName(kind: NameKind, value: string): string | undefined {
  return lookup[kind](normalize(value) as ID);
}

const names: Record<NameKind, Iterable<{ id: string; name: string }>> = {
  item: generation.items,
  ability: generation.abilities,
  move: generation.moves,
};

function oneLetterApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return endA - start <= 1 && endB - start <= 1;
}

function nearName(kind: NameKind, value: string): string | undefined {
  const id = normalize(value);
  if (id.length < 5) return undefined;
  let found: string | undefined;
  for (const entry of names[kind]) {
    if (!oneLetterApart(id, entry.id)) continue;
    if (found !== undefined) return undefined;
    found = entry.name;
  }
  return found;
}

export function canonicalName(kind: NameKind, value: string): string {
  return knownName(kind, value) ?? nearName(kind, value) ?? value;
}
