import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pochStandingsUrl } from '../src/lib/catalog.ts';
import { fetchWithRetry } from './catalog-cache.mjs';

const cleanFile = '.cache/catalog/custom-rules-clean.json';
const phrases =
  /special (?:rule|ruleset|restriction)s?|restricting|"restricted"|(?:is|are) needed in core four|(?:can|may) only use|(?:will be banned|not be allowed) in this tournament/i;

export function customRulesExcerpt(html) {
  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
  const match = phrases.exec(text);
  return match
    ? text
        .slice(
          Math.max(0, match.index - 80),
          match.index + match[0].length + 120
        )
        .trim()
    : null;
}

async function readClean() {
  try {
    const clean = JSON.parse(await readFile(cleanFile, 'utf8'));
    return Array.isArray(clean) ? clean : [];
  } catch {
    return [];
  }
}

async function main() {
  const { teams } = JSON.parse(
    await readFile('src/lib/data/catalog.json', 'utf8')
  );
  const tournaments = new Map();
  for (const team of teams) {
    const url = pochStandingsUrl(team.id);
    if (!url) continue;
    const id = url.split('/').at(-2);
    if (!tournaments.has(id))
      tournaments.set(id, {
        id,
        name: team.reports[0]?.event ?? id,
        url: url.replace(/standings$/, 'details'),
      });
  }
  const clean = await readClean();
  const flags = [];
  let read = 0;
  let failed = 0;
  for (const { id, name, url } of tournaments.values()) {
    if (clean.includes(id)) continue;
    let response;
    try {
      response = await fetchWithRetry(url, {});
    } catch (error) {
      console.warn(`Could not read ${url}: ${error.message}`);
      failed++;
      continue;
    }
    if (!response.ok) {
      console.warn(`Could not read ${url}: ${response.status}`);
      failed++;
      continue;
    }
    read++;
    const excerpt = customRulesExcerpt(await response.text());
    if (!excerpt) {
      clean.push(id);
      continue;
    }
    flags.push({ id, name, url, excerpt });
    console.log(
      `::warning::Possible custom rules: ${name} ${url} — ${excerpt}`
    );
  }
  await mkdir('.cache/catalog', { recursive: true });
  await writeFile(cleanFile, JSON.stringify(clean));
  if (flags.length && process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      `flags=${JSON.stringify(flags)}\n`
    );
  console.log(
    `Custom-rules check: ${read} read, ${flags.length} flagged, ${failed} failed`
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
