import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportUrl } from '../src/lib/catalog.ts';
import {
  standardRuleEvents,
  standingsTournamentId,
  tournamentRulesUrl,
} from '../src/lib/custom-rules.ts';
import { fetchWithRetry } from './catalog-cache.mjs';

const checkedFile = '.cache/catalog/custom-rules.json';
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

async function readChecked(path) {
  try {
    const checked = JSON.parse(await readFile(path, 'utf8'));
    return checked && typeof checked === 'object' && !Array.isArray(checked)
      ? checked
      : {};
  } catch {
    return {};
  }
}

export async function flaggedTournaments(
  path = checkedFile,
  standard = standardRuleEvents
) {
  const checked = await readChecked(path);
  return Object.keys(checked)
    .filter((id) => checked[id] === true && !Object.hasOwn(standard, id))
    .sort();
}

async function main() {
  const { teams } = JSON.parse(
    await readFile('src/lib/data/catalog.json', 'utf8')
  );
  const tournaments = new Map();
  for (const team of teams) {
    for (const report of team.reports) {
      const id = standingsTournamentId(reportUrl(team.id, report));
      if (id && !tournaments.has(id))
        tournaments.set(id, {
          id,
          name: report.event || id,
          url: tournamentRulesUrl(id),
        });
    }
  }
  const checked = await readChecked(checkedFile);
  let read = 0;
  let flagged = 0;
  let failed = 0;
  for (const { id, name, url } of tournaments.values()) {
    if (Object.hasOwn(checked, id)) continue;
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
    checked[id] = Boolean(excerpt);
    if (!excerpt) continue;
    flagged++;
    console.log(
      `::warning::Possible custom rules: ${name} ${url} — ${excerpt}`
    );
  }
  await mkdir('.cache/catalog', { recursive: true });
  await writeFile(checkedFile, JSON.stringify(checked));
  console.log(
    `Custom-rules check: ${read} read, ${flagged} flagged, ${failed} failed`
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
