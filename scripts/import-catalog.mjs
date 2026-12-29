import { createHash } from 'node:crypto';
import {
  appendFile,
  mkdir,
  readFile,
  rename,
  writeFile,
} from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreCatalogAssets } from './sync-assets.mjs';
import { resolveBattleForm } from '../src/lib/battle-forms.ts';
import {
  admittedTeams,
  normalize,
  pochTournamentId,
} from '../src/lib/catalog.ts';
import {
  admitSourceTeams,
  eligibilitySourceTexts,
  openRegulations,
  rejectIneligibleTeam,
  teamEligibilityError,
} from './champions-eligibility.mjs';
import { devonCorpSource, victoryRoadSource } from './catalog-sources.mjs';
import {
  loadIndexPaste,
  enrichPastes,
  mergeSources,
  isLowDataTeam,
  hasRepeatedItem,
} from './catalog-payloads.mjs';
import {
  enrichLinkedSpreads,
  linkedSpreadPairs,
} from './catalog-enrichment.mjs';
import { pochSource, relinkPochTeam } from './poch-source.mjs';
import { sheetSource } from './sheet-source.mjs';
import { admitIndexRows, logSourceSummaries } from './index-admission.mjs';
import { smogonSource } from './smogon-source.mjs';
import { manualSource } from './manual-source.mjs';
import { youtubeSource } from './youtube-priors.mjs';
import { relinkYoutubeTeam } from './youtube-source.mjs';
import { fetchCached as fetchCachedSource } from './catalog-cache.mjs';
import { writeYoutubeDecisions } from './youtube-decisions.mjs';
import {
  foldEventTeams,
  victoryRoadEventsSource,
} from './victory-road-events.mjs';
const currentRegulation = process.env.CURRENT_REGULATION || 'M-D';
const activeRegulations = new Set([currentRegulation, ...openRegulations]);
const catalogSources = [
  sheetSource,
  victoryRoadSource,
  victoryRoadEventsSource,
  devonCorpSource,
  pochSource,
  smogonSource,
  manualSource,
  youtubeSource,
];

const hashSources = (sources) =>
  createHash('sha256').update(sources.join('\n')).digest('hex');

export function deduplicate(teams) {
  const unique = new Map();
  for (const team of teams) {
    const key = team.pasteUrl || team.id;
    const existing = unique.get(key);
    if (!existing) unique.set(key, team);
    else {
      if (existing.regulationInference && !team.regulationInference) {
        existing.regulation = team.regulation;
        delete existing.regulationInference;
      }
      if (!existing.paste && team.paste) {
        existing.members = team.members;
        existing.paste = team.paste;
        existing.pasteNotes = team.pasteNotes;
        delete existing.pasteError;
      }
      existing.sheetIds = [
        ...new Set([...existing.sheetIds, ...team.sheetIds]),
      ];
      existing.reports = [
        ...new Map(
          [...existing.reports, ...team.reports].map((report) => [
            JSON.stringify(report),
            report,
          ])
        ).values(),
      ];
    }
  }
  return [...unique.values()];
}

export async function writeCatalog(path, catalog, previous = null) {
  if (!catalog.teams.length)
    throw new Error('Refusing to write an empty catalog');
  const signature = (value) => JSON.stringify({ ...value, updatedAt: null });
  const stable = previous && signature(previous) === signature(catalog);
  const next = {
    ...catalog,
    updatedAt: stable ? previous.updatedAt : catalog.updatedAt,
  };
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(next, null, 2) + '\n');
  await rename(temporary, path);
}

async function main() {
  const cache = resolve('.cache/catalog');
  const output = resolve('src/lib/data/catalog.json');
  const count = process.env.PASTE_LIMIT
    ? Number(process.env.PASTE_LIMIT)
    : Infinity;
  if ((!Number.isInteger(count) && count !== Infinity) || count < 0)
    throw new Error('PASTE_LIMIT must be a non-negative integer');
  const checkSheet = process.env.CHECK_SHEET === '1';
  await mkdir(cache, { recursive: true });
  const degraded = [];
  const noteDegraded = (name, message) => degraded.push({ name, message });
  let fetching = '';
  function fetchCached(
    name,
    address,
    validate,
    refresh = false,
    { fetchOptions, missingMessage, optional } = {}
  ) {
    return fetchCachedSource(name, address, {
      cache,
      validate,
      refresh,
      offline: process.env.OFFLINE === '1',
      allowStale: process.env.ALLOW_STALE_SOURCE_CACHE === '1',
      fetchOptions,
      missingMessage,
      optional,
      onStale: (file, reason) => {
        const source = fetching || file;
        noteDegraded(
          source,
          `Source ${source}: ${file} could not be refreshed (${reason}); its last good copy was used.`
        );
      },
    });
  }
  if (process.argv.includes('--if-missing') && !checkSheet) {
    try {
      const catalog = JSON.parse(await readFile(output, 'utf8'));
      const catalogTeams = catalog.teams || [];
      if (
        catalog.currentRegulation === currentRegulation &&
        catalogTeams.every((team) => !teamEligibilityError(team))
      ) {
        await restoreCatalogAssets(catalogTeams, {
          fetchCached,
          refresh: process.env.REFRESH === '1',
        });
        return;
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  let priorCatalog = null;
  try {
    priorCatalog = JSON.parse(await readFile(output, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  const previousTeams = (
    Array.isArray(priorCatalog?.teams) ? priorCatalog.teams : []
  )
    .map(relinkPochTeam)
    .map(relinkYoutubeTeam);
  const fullHistory = process.env.REFRESH === '1' || previousTeams.length === 0;
  const activePreviousTeams = fullHistory
    ? previousTeams
    : previousTeams.filter((team) => activeRegulations.has(team?.regulation));
  const reasons = new Map();
  const noteReason = (reason) =>
    reasons.set(reason, (reasons.get(reason) || 0) + 1);
  const frozenTeams = fullHistory
    ? []
    : previousTeams
        .filter((team) => !activeRegulations.has(team?.regulation))
        .filter(
          (team) => !rejectIneligibleTeam('Frozen history', team, noteReason)
        );
  const frozenIds = new Set(
    frozenTeams.map((team) => team?.id).filter((id) => typeof id === 'string')
  );
  const indexRefresh = process.env.REFRESH === '1' || checkSheet;
  const youtubeRefresh =
    process.env.REFRESH === '1' || process.env.YOUTUBE_REFRESH === '1';
  const payloads = new Map();
  const loadPayload = (candidate) => {
    if (payloads.has(candidate.pasteUrl))
      return payloads.get(candidate.pasteUrl);
    const pending = loadIndexPaste(candidate, fetchCached);
    payloads.set(candidate.pasteUrl, pending);
    return pending;
  };
  const ctx = {
    cache,
    fetchCached,
    fullHistory,
    activeRegulations,
    currentRegulation,
    previousTeams,
    activePreviousTeams,
    frozenTeams,
    indexRefresh,
    youtubeRefresh,
    offline: process.env.OFFLINE === '1',
    apiKey: process.env.YOUTUBE_API_KEY,
    canonicalNames: null,
    noteDegraded,
  };
  const loaded = new Map();
  for (const source of catalogSources) {
    fetching = source.name;
    loaded.set(source, (await source.fetch?.(ctx)) ?? {});
  }
  fetching = '';
  const ofKind = (kind) =>
    catalogSources.filter((source) => source.kind === kind);

  let unique = deduplicate(
    ofKind('sheet').flatMap((source) => loaded.get(source).teams)
  ).filter(
    (team) =>
      !rejectIneligibleTeam(`${team.regulation} sheet`, team, noteReason)
  );
  const sourceHash = hashSources([
    ...catalogSources.flatMap((source) => loaded.get(source).hashTexts ?? []),
    [...activeRegulations].join(','),
    JSON.stringify(frozenTeams),
    ...eligibilitySourceTexts,
  ]);
  const stats = await enrichPastes(unique, {
    limit: count,
    previousTeams: activePreviousTeams,
    loadPaste: (team) => loadPayload(team),
  });
  unique = unique.filter(
    (team) =>
      !rejectIneligibleTeam(`${team.regulation} sheet`, team, noteReason)
  );
  const canonicalNames = new Map();
  for (const team of [...frozenTeams, ...unique])
    for (const member of team.members) {
      const resolved = resolveBattleForm(member);
      const key = normalize(resolved.error ? member.pokemon : resolved.pokemon);
      if (!canonicalNames.has(key)) canonicalNames.set(key, member.pokemon);
    }
  ctx.canonicalNames = canonicalNames;
  const youtube = loaded.get(youtubeSource);
  const emitted = new Set(unique.map((team) => team.id));
  const publicBudget =
    count === Infinity ? Infinity : Math.max(0, count - stats.attempted);
  const sourceStats = [];
  const direct = {
    fullHistory,
    activeRegulations,
    frozenIds,
    noteReason,
    sourceStats,
  };
  const { teams: publicTeams, reused } = await admitIndexRows(
    ofKind('index').flatMap((source) => source.rows(loaded.get(source), ctx)),
    {
      ...direct,
      emitted,
      budget: publicBudget,
      loadPayload,
      loadedPayload: (candidate) => payloads.get(candidate.pasteUrl),
      canonicalNames,
      previousTeams: activePreviousTeams,
    }
  );
  await writeYoutubeDecisions(cache, youtube.decisions);
  const { teams: indexed, foldedIds } = foldEventTeams(
    unique,
    publicTeams,
    loaded
      .get(victoryRoadEventsSource)
      .parsed.flatMap(({ candidates }) => candidates)
  );
  const directTeams = [];
  for (const source of ofKind('direct'))
    directTeams.push(
      ...admitSourceTeams(
        source.name,
        await source.teams(loaded.get(source), ctx),
        direct
      )
    );
  const linked = enrichLinkedSpreads(
    deduplicate([...indexed, ...directTeams]),
    linkedSpreadPairs(youtube.admitted),
    { active: youtube.active, previousTeams: activePreviousTeams }
  );
  const listed = new Set([
    ...foldedIds,
    ...linked.teams.flatMap((team) => [team.id, team.pasteUrl || team.id]),
  ]);
  const retainedOpen = fullHistory
    ? []
    : previousTeams.filter(
        (team) =>
          team?.regulation !== currentRegulation &&
          activeRegulations.has(team?.regulation) &&
          !listed.has(team.id) &&
          !listed.has(team.pasteUrl || team.id) &&
          !loaded.get(pochSource).standings.has(pochTournamentId(team.id)) &&
          !rejectIneligibleTeam('Retained history', team, noteReason)
      );
  const admitted = admittedTeams(
    deduplicate([...linked.teams, ...retainedOpen, ...frozenTeams]),
    currentRegulation
  );
  const complete = admitted.filter((team) => !isLowDataTeam(team));
  const lowData = admitted.length - complete.length;
  if (lowData) reasons.set('low_data', lowData);
  const catalogTeams = complete.filter((team) => {
    if (!hasRepeatedItem(team)) return true;
    noteReason('repeated_item');
    console.warn(`Skipped ${team.name || team.id} (repeated item)`);
    return false;
  });
  if (linked.spread_conflict)
    reasons.set('spread_conflict', linked.spread_conflict);
  const sources = mergeSources(
    fullHistory ? [] : priorCatalog?.sources,
    frozenTeams,
    catalogSources.flatMap((source) => source.credits(loaded.get(source)))
  );
  const nextCatalog = {
    updatedAt: new Date().toISOString(),
    currentRegulation,
    sources,
    sourceHash,
    teams: catalogTeams,
  };
  await writeCatalog(output, nextCatalog, priorCatalog);
  const { sprites, items } = await restoreCatalogAssets(catalogTeams, {
    fetchCached,
    refresh: process.env.REFRESH === '1',
  });
  if (reused) console.log(`YouTube decisions reused from cache: ${reused}.`);
  logSourceSummaries(sourceStats, youtube.active);
  if (reasons.size)
    console.log(
      `Skip reasons: ${[...reasons].map(([reason, total]) => `${reason}=${total}`).join(', ')}`
    );
  if (!fullHistory)
    console.log(
      `Frozen history: ${frozenTeams.length} teams considered; refreshing ${[...activeRegulations].join(', ')}.`
    );
  if (retainedOpen.length)
    console.log(
      `Retained ${retainedOpen.length} open-regulation teams no longer listed by a source.`
    );
  console.log(`Linked creator spreads: ${linked.enriched} members enriched.`);
  console.log(
    `Imported ${catalogTeams.length} teams; ${stats.enriched}/${stats.attempted} pastes enriched, ${stats.failed} failed. Catalog written atomically.${sprites ? ` ${sprites.wanted} sprites ready, ${sprites.failed} failed.` : ''}${items ? ` ${items.wanted} item icons ready, ${items.failed} failed.` : ''}`
  );
  for (const { handle, message } of youtube.failures)
    noteDegraded(
      `@${handle}`,
      `YouTube channel @${handle} was not scanned; its earlier teams stay in the catalog. ${message}`
    );
  await reportDegraded(degraded);
}

async function reportDegraded(degraded) {
  for (const { message } of degraded) console.log(`::warning::${message}`);
  const names = new Set(degraded.map(({ name }) => name));
  if (names.size && process.env.GITHUB_OUTPUT)
    await appendFile(
      process.env.GITHUB_OUTPUT,
      `degraded=${[...names].join(', ')}\n`
    );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
