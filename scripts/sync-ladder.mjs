import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { battleSpecies } from '../src/lib/battle-forms.ts';
import { normalize } from '../src/lib/catalog.ts';
import {
  CHAMPIONS_STATS,
  NATURES,
  formatChampionsSpread,
  isCompleteSpread,
} from '../src/lib/paste.ts';

export const ladderIndex = 'https://www.smogon.com/stats/';
const ladderRegulations = ['M-D', 'M-C'];
const ladderFiles = [
  ['vgc2026reg', 'src/lib/data/ladder-partners.json'],
  ['bssreg', 'src/lib/data/ladder-partners-singles.json'],
];
const MIN_SHARE = 0.02;
const MIN_SPREAD_SHARE = 0.01;
const MAX_SPREADS = 5;

const key = (name) => normalize(battleSpecies(name)?.name ?? name);

export function reducePartners(data) {
  const partners = {};
  for (const [name, entry] of Object.entries(data)) {
    const total = Object.values(entry.Abilities ?? {}).reduce(
      (sum, count) => sum + count,
      0
    );
    if (!(total > 0)) continue;
    const row = {};
    for (const [mate, count] of Object.entries(entry.Teammates ?? {})) {
      const share = Math.round((count / total) * 1000) / 1000;
      if (share >= MIN_SHARE) row[key(mate)] = share;
    }
    if (Object.keys(row).length) partners[key(name)] = row;
  }
  return partners;
}

export function reduceSpreads(data) {
  const spreads = {};
  for (const [name, entry] of Object.entries(data)) {
    const total = Object.values(entry.Abilities ?? {}).reduce(
      (sum, count) => sum + count,
      0
    );
    if (!(total > 0)) continue;
    const byNature = {};
    for (const [pair, count] of Object.entries(entry.Spreads ?? {})) {
      const [nature, points = ''] = pair.split(':');
      const values = points.split('/').map(Number);
      const spread = Object.fromEntries(
        CHAMPIONS_STATS.map((stat, index) => [stat, values[index]])
      );
      if (
        !NATURES.includes(nature) ||
        values.length !== 6 ||
        !isCompleteSpread(spread)
      )
        continue;
      (byNature[nature] ??= []).push([
        formatChampionsSpread(spread),
        count / total,
      ]);
    }
    const row = {};
    for (const [nature, pairs] of Object.entries(byNature)) {
      pairs.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const kept = pairs
        .filter(
          ([, share], index) =>
            index === 0 || (index < MAX_SPREADS && share >= MIN_SPREAD_SHARE)
        )
        .map(([spread, share]) => [spread, Math.round(share * 1000) / 1000])
        .filter(([, share]) => share > 0);
      if (kept.length) row[nature] = Object.fromEntries(kept);
    }
    if (Object.keys(row).length) spreads[key(name)] = row;
  }
  return spreads;
}

async function main() {
  const index = await fetch(ladderIndex, {
    signal: AbortSignal.timeout(60000),
    redirect: 'error',
  });
  if (!index.ok) throw new Error(`${index.status} fetching ${ladderIndex}`);
  const months = [...(await index.text()).matchAll(/href="(\d{4}-\d{2})\/"/g)]
    .map((match) => match[1])
    .sort()
    .reverse();
  for (const [prefix, outputPath] of ladderFiles) {
    let written = false;
    for (const regulation of ladderRegulations) {
      for (const month of months.slice(0, 3)) {
        const source = `${ladderIndex}${month}/chaos/gen9champions${prefix}${normalize(regulation)}-1760.json`;
        const response = await fetch(source, {
          signal: AbortSignal.timeout(120000),
          redirect: 'error',
        });
        if (response.status === 404) continue;
        if (!response.ok)
          throw new Error(`${response.status} fetching ${source}`);
        const data = (await response.json()).data ?? {};
        const partners = reducePartners(data);
        const forms = Object.keys(partners).length;
        if (forms < 50) throw new Error(`Only ${forms} forms in ${source}`);
        const output = resolve(outputPath);
        await writeFile(
          output,
          JSON.stringify({
            source,
            month,
            regulation,
            partners,
            spreads: reduceSpreads(data),
          }) + '\n'
        );
        console.log(`Wrote ${forms} ladder rows from ${month} to ${output}.`);
        written = true;
        break;
      }
      if (written) break;
    }
    if (!written)
      throw new Error(
        `No Champions ladder file for ${outputPath} in the latest three months`
      );
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
