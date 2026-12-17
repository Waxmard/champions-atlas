import type { BattleFormat } from './battle-format.ts';
import { readFilters, writeFilters, type MemberFilter } from './catalog.ts';

type Collection = 'wishlist' | 'saved';

const key = (collection: Collection) =>
  `champions-atlas:${collection}-filters:v1`;

export function storedFilters(
  storage: Pick<Storage, 'getItem'>,
  collection: Collection,
  format: BattleFormat
): MemberFilter[] {
  try {
    const params = new URLSearchParams(storage.getItem(key(collection)) ?? '');
    return params.get('format') === format ? readFilters(params) : [];
  } catch {
    return [];
  }
}

export function storeFilters(
  storage: Pick<Storage, 'setItem'>,
  collection: Collection,
  format: BattleFormat,
  filters: MemberFilter[]
): void {
  try {
    storage.setItem(
      key(collection),
      writeFilters(new URLSearchParams({ format }), filters).toString()
    );
  } catch {
    return;
  }
}
