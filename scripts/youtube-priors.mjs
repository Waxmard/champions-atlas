import {
  loadYoutubeSource,
  youtubeImportRows,
  youtubePrior,
  youtubeRetainedSourceText,
} from './youtube-source.mjs';
import { youtubeIndexData } from './youtube-admission.mjs';
import { teamFromIndex } from './catalog-payloads.mjs';
import { readYoutubeDecisions } from './youtube-decisions.mjs';

export function compatibleYoutubePrior(candidate, previousTeams, fromPayload) {
  const prior = youtubePrior(candidate, previousTeams);
  if (!prior || typeof prior.paste !== 'string') return null;
  const payload = { paste: prior.paste, notes: prior.pasteNotes };
  try {
    const team = fromPayload(candidate, payload);
    return team.id === prior.id && team.regulation === prior.regulation
      ? { ...prior, regulationInference: team.regulationInference }
      : null;
  } catch {
    return null;
  }
}

export function youtubeTeamFromPayload(
  candidate,
  payload,
  canonicalNames,
  fromIndex
) {
  const data = youtubeIndexData(candidate, payload);
  return fromIndex(data.candidate, data.payload, canonicalNames);
}

export const youtubeSource = {
  name: 'YouTube',
  kind: 'index',
  async fetch({ cache, youtubeRefresh, offline, apiKey, activePreviousTeams }) {
    const source = await loadYoutubeSource({
      cache,
      refresh: youtubeRefresh,
      offline,
      apiKey,
    });
    const rows = youtubeImportRows(source, activePreviousTeams);
    return {
      active: source.active,
      failures: source.failures,
      rows,
      admitted: [],
      decisions: await readYoutubeDecisions(cache),
      hashTexts: [
        source.active ? source.sourceText : youtubeRetainedSourceText(rows),
      ],
    };
  },
  credits: ({ active, rows }) =>
    rows
      .filter(({ retainedTeams }) => active || retainedTeams.length)
      .map(({ name, url }) => ({ name, url })),
  rows(loaded, { canonicalNames, frozenTeams, activePreviousTeams }) {
    const team = (candidate, payload) =>
      youtubeTeamFromPayload(candidate, payload, canonicalNames, teamFromIndex);
    return loaded.rows.map((row) => ({
      ...row,
      team,
      prior: (candidate) =>
        compatibleYoutubePrior(candidate, activePreviousTeams, team),
      frozen: (candidate) => Boolean(youtubePrior(candidate, frozenTeams)),
      decisions: loaded.decisions,
      admitted: loaded.admitted,
      reuseLoaded: true,
      skipReasons: {},
      scanned: loaded.active ? row.source.videosScanned : undefined,
    }));
  },
};
