import { z } from 'zod';
import type { BattleFormat } from './battle-format.ts';
import { pokemonId } from './pokemon-names.ts';
import { readJson, writeJson } from './storage-json.ts';

const LIMIT = 8;
const namesSchema = z.array(z.string());

const key = (format: BattleFormat) =>
  `champions-atlas:recent-opponents:${format}:v1`;

export function recentOpponents(
  storage: Pick<Storage, 'getItem'>,
  format: BattleFormat
): string[] {
  return readJson(
    storage,
    key(format),
    (value) => namesSchema.parse(value),
    []
  );
}

export function rememberOpponent(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  format: BattleFormat,
  name: string
): string[] {
  const id = pokemonId(name);
  const next = [
    name,
    ...recentOpponents(storage, format).filter(
      (recent) => pokemonId(recent) !== id
    ),
  ].slice(0, LIMIT);
  try {
    writeJson(storage, key(format), next);
  } catch {
    return next;
  }
  return next;
}

export function recentFirst(
  names: readonly string[],
  recents: readonly string[]
): string[] {
  const byId = new Map(names.map((name) => [pokemonId(name), name]));
  const first = new Set(
    recents.flatMap((recent) => byId.get(pokemonId(recent)) ?? [])
  );
  return [...first, ...names.filter((name) => !first.has(name))];
}
