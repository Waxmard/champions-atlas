import { z } from 'zod';
import rawCatalog from './data/catalog.json' with { type: 'json' };
import { teamFormat } from './battle-format.ts';
import { resolveBattleForm } from './battle-forms.ts';
import { readBoundedJson } from './bounded-json.ts';
import {
  catalogManifestPath,
  normalize,
  youtubeChannelNames,
  type Team,
} from './catalog.ts';
import { collectionEvent, videoEvent } from './source-labels.ts';
import { reportSchema, textSchema } from './spread-provenance.ts';
import { originalSchema } from './workbench.ts';
import type { LadderData, UsageSource } from './ladder.ts';
import { later } from './timers.ts';

interface CatalogSource {
  name: string;
  url: string;
}

export interface CatalogData {
  updatedAt: string;
  currentRegulation: string;
  sources: CatalogSource[];
  sourceHash: string;
  teams: Team[];
}

interface CatalogManifest {
  schemaVersion: 1;
  updatedAt: string;
  currentRegulation: string;
  sourceHash: string;
  bundleHash: string;
  bundlePath: string;
}

export interface CatalogBundle extends CatalogData {
  schemaVersion: 1;
  bundleHash?: string;
  latestBatch?: { addedAt: string; ids: string[] };
  singlesBatch?: { addedAt: string; ids: string[] };
  ladder?: { doubles: LadderData; singles: LadderData };
  tournamentUsage?: UsageSource;
  customRuleFlags?: string[];
}

const bundledCatalog = rawCatalog as CatalogData;
export default bundledCatalog;

export const MANIFEST_MAX_BYTES = 64 * 1024;
const BUNDLE_MAX_BYTES = 15 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;

const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const isoTimestampSchema = textSchema
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)));
const nonEmptyTextSchema = textSchema.refine(
  (value) => value.trim().length > 0
);

const manifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    updatedAt: isoTimestampSchema,
    currentRegulation: nonEmptyTextSchema,
    sourceHash: hashSchema,
    bundleHash: hashSchema,
    bundlePath: textSchema,
  })
  .refine(
    (manifest) =>
      manifest.bundlePath === `/catalog/bundle-${manifest.bundleHash}.json`
  );

const catalogSourceSchema = z.object({
  name: nonEmptyTextSchema,
  url: nonEmptyTextSchema,
});

const catalogTeamSchema = originalSchema
  .extend({
    id: nonEmptyTextSchema,
    name: nonEmptyTextSchema,
    regulation: nonEmptyTextSchema,
    sheetIds: z.array(textSchema),
    creator: textSchema,
    publishedAt: textSchema,
    replicaCode: textSchema.nullable(),
    replicaStatus: textSchema,
    reports: z.array(reportSchema),
    pasteNotes: textSchema.nullable(),
  })
  .refine((team) =>
    team.members.every((member) => resolveBattleForm(member).error === null)
  );

const shareSchema = z.record(z.string(), z.number());
const usageTableSchema = z.record(
  z.string(),
  z.object({
    items: shareSchema,
    abilities: shareSchema,
    moves: shareSchema,
    builds: z
      .array(
        z.object({
          share: z.number(),
          item: textSchema,
          ability: textSchema,
          moves: z.array(textSchema),
        })
      )
      .optional(),
  })
);
const ladderSchema = z
  .object({
    regulation: nonEmptyTextSchema,
    partners: z.record(z.string(), shareSchema),
    spreads: z.record(z.string(), z.record(z.string(), shareSchema)),
    usage: usageTableSchema.optional(),
  })
  .loose();

const bundleSchema = z
  .object({
    schemaVersion: z.literal(1),
    updatedAt: isoTimestampSchema,
    currentRegulation: nonEmptyTextSchema,
    sourceHash: hashSchema,
    bundleHash: hashSchema.optional(),
    latestBatch: z
      .object({ addedAt: isoTimestampSchema, ids: z.array(textSchema) })
      .optional(),
    singlesBatch: z
      .object({ addedAt: isoTimestampSchema, ids: z.array(textSchema) })
      .optional(),
    ladder: z
      .object({ doubles: ladderSchema, singles: ladderSchema })
      .optional(),
    tournamentUsage: z
      .object({ regulation: textSchema, usage: usageTableSchema.optional() })
      .loose()
      .optional(),
    customRuleFlags: z.array(textSchema).optional(),
    sources: z.array(catalogSourceSchema).min(1),
    teams: z.array(catalogTeamSchema).min(1),
  })
  .refine(
    (bundle) =>
      new Set(bundle.teams.map((team) => team.id)).size === bundle.teams.length
  );

export function validateCatalogManifest(value: unknown): CatalogManifest {
  const parsed = manifestSchema.safeParse(value);
  if (!parsed.success) throw new Error('Invalid catalog manifest.');
  return parsed.data;
}

export function validateCatalogBundle(value: unknown): CatalogBundle {
  const parsed = bundleSchema.safeParse(value);
  if (!parsed.success) throw new Error('Invalid catalog bundle.');
  return parsed.data as CatalogBundle;
}

export function selectStoredCatalogBundle(
  value: unknown,
  baselineUpdatedAt: string
): CatalogBundle | null {
  const parsed = bundleSchema.safeParse(value);
  if (!parsed.success) return null;
  return Date.parse(parsed.data.updatedAt) >= Date.parse(baselineUpdatedAt)
    ? (parsed.data as CatalogBundle)
    : null;
}

function isEligibleCatalogCandidate(
  candidate: {
    updatedAt: string;
    sourceHash: string;
    bundleHash?: string;
  },
  current: {
    updatedAt: string;
    sourceHash: string;
    bundleHash?: string;
  },
  baselineUpdatedAt = bundledCatalog.updatedAt
): boolean {
  const candidateTime = Date.parse(candidate.updatedAt);
  const currentTime = Date.parse(current.updatedAt);
  const baselineTime = Date.parse(baselineUpdatedAt);
  if (
    Number.isNaN(candidateTime) ||
    Number.isNaN(currentTime) ||
    Number.isNaN(baselineTime)
  )
    return false;
  if (candidateTime < baselineTime || candidateTime < currentTime) return false;
  if (candidate.bundleHash && current.bundleHash)
    return (
      candidate.bundleHash !== current.bundleHash ||
      candidate.sourceHash !== current.sourceHash
    );
  return (
    candidate.sourceHash !== current.sourceHash || candidateTime > currentTime
  );
}

export function defaultCatalogEndpoint(): string {
  const catalogUrl = import.meta.env?.VITE_CATALOG_URL;
  if (typeof catalogUrl === 'string') return catalogUrl.trim();
  const projectId = import.meta.env?.VITE_FIREBASE_PROJECT_ID?.trim();
  if (!projectId) return '';
  return `https://${projectId}.web.app${catalogManifestPath}`;
}

async function fetchJsonWithLimit(
  url: string,
  maxBytes: number,
  fetcher: typeof fetch,
  outerSignal?: AbortSignal
): Promise<unknown> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  outerSignal?.addEventListener('abort', onAbort, { once: true });
  const cancelTimeout = later(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetcher(url, {
      method: 'GET',
      cache: 'no-cache',
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    return await readBoundedJson(response, maxBytes, 'Catalog');
  } finally {
    cancelTimeout();
    outerSignal?.removeEventListener('abort', onAbort);
  }
}

export async function fetchCatalogUpdate(
  current: { updatedAt: string; sourceHash: string; bundleHash?: string },
  options: {
    endpoint?: string;
    fetcher?: typeof fetch;
    signal?: AbortSignal;
    baselineUpdatedAt?: string;
  } = {}
): Promise<{ bundleHash: string; bundle: CatalogBundle } | null> {
  const endpoint = (options.endpoint ?? defaultCatalogEndpoint()).trim();
  if (!endpoint) return null;
  const fetcher = options.fetcher ?? fetch;
  const baselineUpdatedAt =
    options.baselineUpdatedAt ?? bundledCatalog.updatedAt;

  try {
    const rawManifest = await fetchJsonWithLimit(
      endpoint,
      MANIFEST_MAX_BYTES,
      fetcher,
      options.signal
    );
    const manifest = validateCatalogManifest(rawManifest);
    if (!isEligibleCatalogCandidate(manifest, current, baselineUpdatedAt))
      return null;

    const bundleUrl = new URL(manifest.bundlePath, endpoint).toString();
    const rawBundle = await fetchJsonWithLimit(
      bundleUrl,
      BUNDLE_MAX_BYTES,
      fetcher,
      options.signal
    );
    const bundle = validateCatalogBundle(rawBundle);
    if (
      bundle.updatedAt !== manifest.updatedAt ||
      bundle.currentRegulation !== manifest.currentRegulation ||
      bundle.sourceHash !== manifest.sourceHash ||
      !isEligibleCatalogCandidate(
        {
          updatedAt: bundle.updatedAt,
          sourceHash: bundle.sourceHash,
          bundleHash: manifest.bundleHash,
        },
        current,
        baselineUpdatedAt
      )
    )
      return null;

    return { bundleHash: manifest.bundleHash, bundle };
  } catch {
    return null;
  }
}

function isYoutubeCopy(team: Team): boolean {
  const channels = youtubeChannelNames(team.reports);
  return (
    channels.length > 0 &&
    team.reports.every((report) =>
      channels.some(
        (name) =>
          report.event === collectionEvent(name) ||
          report.event === videoEvent(name)
      )
    )
  );
}

const setsKey = (team: Team) =>
  [
    team.regulation,
    teamFormat(team),
    ...team.members
      .map((member) =>
        [
          normalize(member.pokemon),
          normalize(member.item ?? ''),
          normalize(member.ability ?? ''),
          member.moves.map(normalize).sort().join(','),
          normalize(member.nature ?? ''),
          normalize(member.spread ?? ''),
        ].join('@')
      )
      .sort(),
  ].join('|');

export function mergeYoutubeCopies(teams: readonly Team[]): Team[] {
  const groups = new Map<string, Team[]>();
  for (const team of teams) {
    const key = setsKey(team);
    const group = groups.get(key);
    if (group) group.push(team);
    else groups.set(key, [team]);
  }
  const copies = new Set<Team>();
  const added = new Map<Team, Team[]>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const copy of group) {
      if (!isYoutubeCopy(copy) || copy.members.some((member) => !member.spread))
        continue;
      const originals = group.filter(
        (team) =>
          team.pasteUrl &&
          team.publishedAt &&
          team.publishedAt <= copy.publishedAt &&
          !isYoutubeCopy(team)
      );
      if (originals.length !== 1) continue;
      copies.add(copy);
      added.set(originals[0], [...(added.get(originals[0]) ?? []), copy]);
    }
  }
  return teams
    .filter((team) => !copies.has(team))
    .map((team) => {
      const merged = added.get(team);
      if (!merged) return team;
      const seen = new Set(
        team.reports.map((report) => JSON.stringify(report))
      );
      const reports = [...team.reports];
      for (const report of merged.flatMap((copy) => copy.reports)) {
        const key = JSON.stringify(report);
        if (seen.has(key)) continue;
        seen.add(key);
        reports.push(report);
      }
      return {
        ...team,
        reports,
        mergedIds: [
          ...(team.mergedIds ?? []),
          ...merged.map((copy) => copy.id),
        ],
      };
    });
}
