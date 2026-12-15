import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectionEvent, videoEvent } from '../src/lib/source-labels.ts';
import { teamFromIndex } from './catalog-payloads.mjs';
import { supportedRegulations } from './champions-eligibility.mjs';

const manualName = 'Manual teams';
const listPath =
  process.env.MANUAL_TEAMS ??
  fileURLToPath(new URL('./data/manual-teams.json', import.meta.url));

export const manualEntries = listPath
  ? JSON.parse(readFileSync(listPath, 'utf8')).teams
  : [];

const text = (value) => typeof value === 'string' && value.trim() !== '';
const link = (value) => text(value) && value.startsWith('https://');
const rules = {
  id: (value) => text(value) && /^[A-Za-z0-9_-]+$/.test(value),
  name: text,
  creator: (value) => value === undefined || typeof value === 'string',
  regulation: (value) => supportedRegulations.includes(value),
  format: (value) => value === 'singles' || value === 'doubles',
  publishedAt: (value) => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value),
  sourceName: text,
  sourceUrl: link,
  link,
  replicaCode: (value) =>
    value === undefined || (text(value) && /^[A-Z0-9]+$/.test(value)),
};
for (const entry of manualEntries)
  for (const [field, valid] of Object.entries(rules))
    if (!valid(entry?.[field]))
      throw new Error(`${manualName}: ${entry?.id}: invalid ${field}`);
if (new Set(manualEntries.map(({ id }) => id)).size !== manualEntries.length)
  throw new Error(`${manualName}: duplicate team id`);

export const manualPaste = (entry) =>
  readFileSync(
    join(dirname(listPath), 'manual-teams', `${entry.id}.txt`),
    'utf8'
  ).trim();

export function manualTeam(entry, paste, canonicalNames = new Map()) {
  const video = /^https:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/)/.test(
    entry.link
  );
  const team = teamFromIndex(
    {
      regulation: entry.regulation,
      pasteUrl: '',
      name: entry.name,
      creator: entry.creator ?? '',
      replicaCode: entry.replicaCode,
      ...(entry.format === 'singles' && { format: 'singles' }),
      reports: [
        {
          event: collectionEvent(entry.sourceName),
          rank: '',
          sourceUrl: entry.sourceUrl,
        },
        {
          event: video
            ? videoEvent(entry.sourceName)
            : `${entry.sourceName} post`,
          rank: '',
          sourceUrl: entry.link,
          ...(video && { videoTitle: entry.name }),
        },
      ],
    },
    { paste, publishedAt: entry.publishedAt },
    canonicalNames
  );
  return { ...team, id: `manual-${entry.id}` };
}

export const manualSource = {
  name: manualName,
  kind: 'direct',
  credits: () => [
    ...new Map(
      manualEntries.map(({ sourceName, sourceUrl }) => [
        sourceUrl,
        { name: sourceName, url: sourceUrl },
      ])
    ).values(),
  ],
  teams: (_loaded, { canonicalNames }) => ({
    teams: manualEntries.map((entry) => {
      try {
        return manualTeam(entry, manualPaste(entry), canonicalNames);
      } catch (error) {
        throw new Error(`${manualName}: ${entry.id}: ${error.message}`, {
          cause: error,
        });
      }
    }),
    skipped: [],
  }),
};
