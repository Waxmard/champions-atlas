import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { battleSpecies } from '../src/lib/battle-forms.ts';
import { isMegaSpecies, formId, pokemonId } from '../src/lib/pokemon-names.ts';
import { normalize } from '../src/lib/catalog.ts';
import { rosterRegulations } from '../src/lib/rosters.ts';
import {
  CHAMPIONS_STATS,
  NATURES,
  formatChampionsSpread,
  isCompleteSpread,
} from '../src/lib/paste.ts';

export const ladderIndex = 'https://www.smogon.com/stats/';
export const ladderRegulations = rosterRegulations.slice(-2).reverse();
const ladderFiles = [
  ['vgc2026reg', 'src/lib/data/ladder-partners.json'],
  ['bssreg', 'src/lib/data/ladder-partners-singles.json'],
];
const MIN_SHARE = 0.02;
const MIN_SPREAD_SHARE = 0.01;
const MAX_SPREADS = 5;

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
      if (share >= MIN_SHARE) row[formId(mate)] = share;
    }
    if (Object.keys(row).length) partners[formId(name)] = row;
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
    if (Object.keys(row).length) spreads[formId(name)] = row;
  }
  return spreads;
}

const share = (count, total) => Math.round((count / total) * 1000) / 1000;

export function reduceUsage(data) {
  const sums = {};
  for (const [name, entry] of Object.entries(data)) {
    const total = Object.values(entry.Abilities ?? {}).reduce(
      (sum, count) => sum + count,
      0
    );
    if (!(total > 0)) continue;
    const mega = isMegaSpecies(battleSpecies(name)?.name ?? name);
    const row = (sums[pokemonId(name)] ??= {
      total: 0,
      baseTotal: 0,
      items: {},
      abilities: {},
      moves: {},
    });
    row.total += total;
    if (!mega) row.baseTotal += total;
    for (const [field, counts] of [
      ['items', entry.Items],
      ['moves', entry.Moves],
      ['abilities', mega ? {} : entry.Abilities],
    ])
      for (const [id, count] of Object.entries(counts ?? {})) {
        const key = normalize(id);
        if (key && key !== 'nothing')
          row[field][key] = (row[field][key] ?? 0) + count;
      }
  }
  const usage = {};
  for (const [key, row] of Object.entries(sums)) {
    const kept = (counts, total) =>
      Object.fromEntries(
        Object.entries(counts)
          .map(([id, count]) => [id, total ? share(count, total) : 0])
          .filter(([, value]) => value >= MIN_SHARE)
      );
    const out = {
      items: kept(row.items, row.total),
      abilities: kept(row.abilities, row.baseTotal),
      moves: kept(row.moves, row.total),
    };
    if (Object.values(out).some((shares) => Object.keys(shares).length))
      usage[key] = out;
  }
  return usage;
}

export const previousMonth = (now) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 7);

export const ladderOverdue = (month, now) =>
  month < previousMonth(now) && now.getUTCDate() > 3;

const readLadder = async (outputPath) =>
  JSON.parse(await readFile(resolve(outputPath), 'utf8'));

const readMonths = () =>
  Promise.all(
    ladderFiles.map(
      async ([, outputPath]) => (await readLadder(outputPath)).month
    )
  );

async function sync(ifStale, wanted) {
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
    const existing = await readLadder(outputPath);
    if (ifStale && existing.month >= wanted) continue;
    let found = false;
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
        if (source === existing.source && existing.usage) {
          console.log(`Ladder ${outputPath} unchanged (${month}).`);
          found = true;
          break;
        }
        const data = (await response.json()).data ?? {};
        const partners = reducePartners(data);
        const forms = Object.keys(partners).length;
        if (forms < 50) {
          console.warn(`Only ${forms} forms in ${source}; skipped.`);
          continue;
        }
        const output = resolve(outputPath);
        await writeFile(
          output,
          JSON.stringify({
            source,
            month,
            regulation,
            partners,
            spreads: reduceSpreads(data),
            usage: reduceUsage(data),
          }) + '\n'
        );
        console.log(`Wrote ${forms} ladder rows from ${month} to ${output}.`);
        found = true;
        break;
      }
      if (found) break;
    }
    if (!found && !ifStale)
      throw new Error(
        `No Champions ladder file for ${outputPath} in the latest three months`
      );
  }
}

async function main(
  ifStale = process.argv.includes('--if-stale'),
  now = new Date()
) {
  const wanted = previousMonth(now);
  const before = await readMonths();
  if (ifStale && before.every((month) => month >= wanted)) {
    console.log(`Ladder data is current (${before.join(', ')}).`);
    return;
  }
  if (!ifStale) return sync(false, wanted);
  try {
    await sync(true, wanted);
  } catch (error) {
    console.log(`::warning::Ladder sync failed: ${error.message}`);
  }
  if ((await readMonths()).some((month) => ladderOverdue(month, now))) {
    console.log(`::warning::Ladder data for ${wanted} is not available yet.`);
    if (process.env.GITHUB_OUTPUT)
      await appendFile(process.env.GITHUB_OUTPUT, `overdue=${wanted}\n`);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
