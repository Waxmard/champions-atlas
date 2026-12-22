import { regulationLabel } from './catalog.ts';

type Collection = 'wishlist' | 'saved';

const regulationsKey = (collection: Collection) =>
  `champions-atlas:${collection}-regulations:v1`;

const ordered = (values: readonly string[]) =>
  [...new Set(values)].sort(
    (a, b) =>
      Number(a === 'Unknown') - Number(b === 'Unknown') || b.localeCompare(a)
  );

export const readRegulations = (params: Pick<URLSearchParams, 'getAll'>) =>
  ordered(params.getAll('reg').filter((value) => /^[\w-]{1,20}$/.test(value)));

export function writeRegulations(
  params: URLSearchParams,
  selected: readonly string[]
) {
  const result = new URLSearchParams(params);
  result.delete('reg');
  result.delete('page');
  for (const regulation of selected) result.append('reg', regulation);
  return result;
}

export const regulationOptions = (
  teams: readonly { regulation: string }[],
  selected: readonly string[]
) => ordered([...teams.map((team) => team.regulation), ...selected]);

export const matchesRegulation = (
  regulation: string,
  selected: readonly string[]
) => !selected.length || selected.includes(regulation);

export const regulationChips = (
  selected: readonly string[],
  onchange: (selected: string[]) => void
) =>
  selected.map((regulation) => ({
    label: regulationLabel(regulation),
    onremove: () => onchange(selected.filter((value) => value !== regulation)),
  }));

export function readStoredRegulations(
  storage: Pick<Storage, 'getItem'>,
  collection: Collection
): string[] {
  try {
    return readRegulations(
      new URLSearchParams(storage.getItem(regulationsKey(collection)) ?? '')
    );
  } catch {
    return [];
  }
}

export function writeStoredRegulations(
  storage: Pick<Storage, 'setItem'>,
  collection: Collection,
  selected: readonly string[]
): void {
  try {
    storage.setItem(
      regulationsKey(collection),
      writeRegulations(new URLSearchParams(), selected).toString()
    );
  } catch {
    return;
  }
}
