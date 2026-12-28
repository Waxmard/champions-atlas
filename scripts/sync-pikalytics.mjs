import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from '../src/lib/catalog.ts';
import { pokemonId } from '../src/lib/pokemon-names.ts';
import { ladderRegulations } from './sync-ladder.mjs';

const pikalyticsIndex = 'https://www.pikalytics.com/ai/pokedex/';
const outputPath = 'src/lib/data/usage-pikalytics.json';
const headers = {
  'User-Agent': 'champions-atlas (+https://github.com/Waxmard/champions-atlas)',
};
const MIN_SHARE = 0.02;
const MIN_ROWS = 20;
const DELAY_MS = 500;
const sections = [
  ['moves', 'Common Moves'],
  ['abilities', 'Common Abilities'],
  ['items', 'Common Items'],
];

export function parsePikalyticsIndex(markdown) {
  return [
    ...new Set(
      [...markdown.matchAll(/^\| \d+ \| \*\*(.+?)\*\* \|/gm)].map(
        (match) => match[1]
      )
    ),
  ];
}

export function usageOverdue(fetchedAt, today) {
  return Date.parse(today) - Date.parse(fetchedAt) >= 3 * 86400000;
}

export function parsePikalyticsPage(markdown) {
  const chunks = markdown.split(/^## /m);
  const row = {};
  for (const [field, heading] of sections) {
    const chunk = chunks.find((text) => text.startsWith(`${heading}\n`)) ?? '';
    row[field] = Object.fromEntries(
      [...chunk.matchAll(/^- \*\*(.+?)\*\*: ([\d.]+)%\s*$/gm)]
        .map(([, name, percent]) => [
          normalize(name),
          Math.round(Number(percent) * 10) / 1000,
        ])
        .filter(([key, share]) => key && share >= MIN_SHARE)
    );
  }
  const builds = [
    ...markdown.matchAll(
      /^### Build \d+: \d+ of \d+ teams \(([\d.]+)%\)\n+- \*\*Item\*\*: (.+)\n- \*\*Ability\*\*: (.+)\n- \*\*Moves\*\*: (.+)$/gm
    ),
  ]
    .slice(0, 3)
    .map(([, percent, item, ability, moves]) => ({
      share: Math.round(Number(percent) * 10) / 1000,
      item,
      ability,
      moves: moves.split(', '),
    }));
  if (!Object.values(row).some((shares) => Object.keys(shares).length))
    return undefined;
  if (builds.length) row.builds = builds;
  return row;
}

async function page(url) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(60000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`${response.status} fetching ${url}`);
  return response.text();
}

async function sync(regulation, today) {
  const format = `gen9championsvgc2026reg${normalize(regulation)}`;
  const source = `${pikalyticsIndex}${format}`;
  const usage = {};
  const skipped = [];
  for (const name of parsePikalyticsIndex(await page(source))) {
    const id = pokemonId(name);
    if (usage[id]) continue;
    await new Promise((done) => setTimeout(done, DELAY_MS));
    try {
      const row = parsePikalyticsPage(
        await page(`${source}/${encodeURIComponent(name)}`)
      );
      if (row) usage[id] = row;
    } catch (error) {
      skipped.push(`${name}: ${error.message}`);
    }
  }
  if (skipped.length)
    throw new Error(`Skipped ${skipped.length} pages: ${skipped.join('; ')}`);
  const rows = Object.keys(usage).length;
  if (rows < MIN_ROWS)
    throw new Error(`Only ${rows} Pokémon parsed from ${source}`);
  await writeFile(
    resolve(outputPath),
    JSON.stringify({ source, regulation, fetchedAt: today, usage }) + '\n'
  );
  console.log(`Wrote ${rows} Pikalytics usage rows for ${regulation}.`);
}

async function main(
  ifStale = process.argv.includes('--if-stale'),
  now = new Date()
) {
  const regulation = ladderRegulations[0];
  const today = now.toISOString().slice(0, 10);
  const existing = JSON.parse(await readFile(resolve(outputPath), 'utf8'));
  if (
    ifStale &&
    existing.regulation === regulation &&
    existing.fetchedAt === today
  ) {
    console.log(`Pikalytics usage is current (${today}).`);
    return;
  }
  if (!ifStale) return sync(regulation, today);
  try {
    await sync(regulation, today);
  } catch (error) {
    console.log(`::warning::Pikalytics sync failed: ${error.message}`);
    if (process.env.GITHUB_OUTPUT && usageOverdue(existing.fetchedAt, today))
      await appendFile(
        process.env.GITHUB_OUTPUT,
        `stale=Pikalytics usage (last updated ${existing.fetchedAt})\n`
      );
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
