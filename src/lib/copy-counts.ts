import { z } from 'zod';
import { mergeRegulationOverrides } from './regulation-overrides.ts';

export const copyCountsKey = 'champions-atlas:copy-counts:v1';

export const maxCopies = 6;

const countsSchema = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9]{1,1500}$/),
      count: z.number().int().min(1).max(maxCopies),
      at: z.number(),
    })
  )
  .max(1500);

export type CopyCount = z.infer<typeof countsSchema>[number];

export function parseCopyCounts(value: unknown): CopyCount[] {
  return countsSchema.parse(value);
}

export function readCopyCounts(
  storage: Pick<Storage, 'getItem'>
): CopyCount[] | null {
  try {
    const raw = storage.getItem(copyCountsKey);
    return raw === null ? [] : parseCopyCounts(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeCopyCounts(
  storage: Pick<Storage, 'setItem'>,
  counts: CopyCount[]
): void {
  storage.setItem(copyCountsKey, JSON.stringify(counts));
}

export const mergeCopyCounts = mergeRegulationOverrides<CopyCount>;

export function copyCount(counts: readonly CopyCount[], id: string): number {
  return counts.find((entry) => entry.id === id)?.count ?? 1;
}

export function setCopyCount(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  id: string,
  count: number
): CopyCount[] {
  const counts = readCopyCounts(storage);
  if (counts === null)
    throw new Error(
      'Copies owned could not be read. Existing data has been left untouched.'
    );
  const merged = mergeCopyCounts(counts, [{ id, count, at: Date.now() }]);
  writeCopyCounts(storage, merged);
  return merged;
}
