import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bestEvidence,
  catalogManifestPath,
  writeFilters,
  youtubeChannelNames,
} from '../src/lib/catalog.ts';
import { pokemonId } from '../src/lib/pokemon-names.ts';
import { battleFormats, teamFormat } from '../src/lib/battle-format.ts';
import { openRegulations } from './champions-eligibility.mjs';
import { hasCompleteEvs } from '../src/lib/paste.ts';
import {
  deliver,
  documentsUrl,
  firestore,
  googleAccessToken,
  openApns,
  pushAccount,
  registeredDevices,
} from './push-delivery.mjs';

const COLLAPSE_ID = 'catalog-new-teams';
const POKEMON_COLLAPSE_ID = 'catalog-pokemon-teams';

const listFormat = new Intl.ListFormat('en-GB', { type: 'conjunction' });

function batchTeams(bundle, withoutEvs, format, open) {
  const batch = format === 'singles' ? bundle.singlesBatch : bundle.latestBatch;
  const ids = new Set(batch?.ids);
  return bundle.teams.filter(
    (team) =>
      ids.has(team.id) &&
      teamFormat(team) === format &&
      [bundle.currentRegulation, ...open].includes(team.regulation) &&
      (withoutEvs || hasCompleteEvs(team))
  );
}

function sourcesBody(teams, current) {
  const counts = new Map();
  for (const team of teams) {
    const best = bestEvidence(team, current);
    const source =
      youtubeChannelNames(team.reports)[0] ??
      (best.platform === 'Tournament' ? best.event.trim() : '');
    if (source) counts.set(source, (counts.get(source) ?? 0) + 1);
  }
  const sources = [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([source]) => source);
  const shown = sources.slice(0, 3);
  if (sources.length > 3) shown.push(`${sources.length - 3} more`);
  return shown.length ? listFormat.format(shown) : 'Tap to see them';
}

export function newTeamsAlert(
  bundle,
  withoutEvs = true,
  format = 'doubles',
  open = openRegulations
) {
  const teams = batchTeams(bundle, withoutEvs, format, open);
  if (!teams.length) return null;
  const current = bundle.currentRegulation;
  const regulations = new Set(teams.map((team) => team.regulation));
  const label = regulations.size === 1 ? ` Reg ${[...regulations][0]}` : '';
  return {
    title: `${teams.length} new${label} ${format} ${teams.length === 1 ? 'team' : 'teams'}`,
    body: sourcesBody(teams, current),
    path: `?new=1&format=${format}`,
  };
}

export function pokemonAlert(
  bundle,
  pokemon,
  withoutEvs = true,
  format = 'doubles',
  open = openRegulations
) {
  const watched = new Map(pokemon.map((name) => [pokemonId(name), name]));
  const found = new Set();
  const teams = batchTeams(bundle, withoutEvs, format, open).filter((team) => {
    const matched = team.members
      .map((member) => pokemonId(member.pokemon))
      .filter((id) => watched.has(id));
    for (const id of matched) found.add(id);
    return matched.length > 0;
  });
  if (!teams.length) return null;
  const names = [...watched]
    .filter(([id]) => found.has(id))
    .map(([, name]) => name);
  const shown = names.slice(0, 2);
  if (names.length > 2) shown.push(`${names.length - 2} more`);
  return {
    title: `${teams.length} new ${format} ${teams.length === 1 ? 'team' : 'teams'} with ${listFormat.format(shown)}`,
    body: sourcesBody(teams, bundle.currentRegulation),
    path:
      names.length === 1
        ? `?${writeFilters(new URLSearchParams({ new: '1', format }), [
            { pokemon: names[0], item: '', ability: '', move: '' },
          ])}`
        : `?new=1&format=${format}`,
  };
}

export function dueFormats(batches, state) {
  const announced = {
    doubles: state?.fields?.announced?.stringValue,
    singles: state?.fields?.announcedSingles?.stringValue,
  };
  return battleFormats.filter(
    (format) => batches[format] && announced[format] !== batches[format].addedAt
  );
}

export function devicePrefs(fields = {}) {
  return {
    newTeams: fields.newTeams?.booleanValue !== false,
    newTeamsWithoutEvs: fields.newTeamsWithoutEvs?.booleanValue !== false,
    pokemon: (fields.pokemon?.arrayValue?.values ?? [])
      .map((value) => value.stringValue)
      .filter(Boolean),
    pokemonWithoutEvs: fields.pokemonWithoutEvs?.booleanValue !== false,
    formats: battleFormats.filter(
      (format) => fields[format]?.booleanValue !== false
    ),
  };
}

export function devicePushes(bundle, prefs, due) {
  return due
    .filter((format) => prefs.formats.includes(format))
    .flatMap((format) => {
      const suffix = format === 'singles' ? '-singles' : '';
      return [
        prefs.newTeams && [
          `${COLLAPSE_ID}${suffix}`,
          newTeamsAlert(bundle, prefs.newTeamsWithoutEvs, format),
        ],
        prefs.pokemon.length > 0 && [
          `${POKEMON_COLLAPSE_ID}${suffix}`,
          pokemonAlert(bundle, prefs.pokemon, prefs.pokemonWithoutEvs, format),
        ],
      ];
    })
    .filter((push) => push?.[1]);
}

export async function notifyNewTeams({
  hostingDir = '.cache/hosting',
  env = process.env,
} = {}) {
  const account = pushAccount(env);
  const manifest = JSON.parse(
    await readFile(join(hostingDir, catalogManifestPath), 'utf8')
  );
  const bundle = JSON.parse(
    await readFile(
      join(hostingDir, 'catalog', `bundle-${manifest.bundleHash}.json`),
      'utf8'
    )
  );
  const testIds = (env.ANNOUNCE_TEAM_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  if (testIds.length) {
    const unknown = testIds.filter(
      (id) => !bundle.teams.some((team) => team.id === id)
    );
    if (unknown.length)
      throw new Error(`Unknown team ID(s): ${unknown.join(' ')}`);
    bundle.latestBatch = { ids: testIds };
    bundle.singlesBatch = { ids: testIds };
  }
  const batches = { doubles: bundle.latestBatch, singles: bundle.singlesBatch };
  const withBatch = battleFormats.filter((format) => batches[format]);
  if (!withBatch.length) return 'No batch of new teams yet; nothing sent.';

  const accessToken = await googleAccessToken(account);
  const documents = documentsUrl(account);
  const due = testIds.length
    ? withBatch
    : dueFormats(
        batches,
        await firestore(accessToken, `${documents}/pushState/catalog`)
      );
  if (!due.length) return 'No new teams; nothing sent.';
  let summary =
    'The latest batch has no current-regulation teams; nothing sent.';

  if (due.some((format) => newTeamsAlert(bundle, true, format))) {
    const devices = (
      await registeredDevices(accessToken, documents, [
        'newTeams',
        'newTeamsWithoutEvs',
        'pokemon',
        'pokemonWithoutEvs',
        'doubles',
        'singles',
      ])
    ).map(({ name, fields }) => ({ name, prefs: devicePrefs(fields) }));
    const onlyDevice = env.ANNOUNCE_DEVICE?.trim();
    if (
      onlyDevice &&
      !devices.some(({ name }) => name.endsWith(`/${onlyDevice}`))
    )
      throw new Error(`Unknown device: ${onlyDevice}`);

    const { sessions, authorization } = openApns(env);
    const counts = { sent: 0, dead: 0, rejected: 0, failed: 0 };
    try {
      for (const { name, prefs } of devices) {
        if (onlyDevice && !name.endsWith(`/${onlyDevice}`)) continue;
        const pushes = devicePushes(bundle, prefs, due);
        for (const [collapseId, { path, ...alert }] of pushes) {
          const outcome = await deliver(
            sessions,
            authorization,
            name.split('/').pop(),
            JSON.stringify({ aps: { alert }, path }),
            collapseId
          );
          if (outcome === 'sent') counts.sent++;
          else if (outcome === 'dead') {
            counts.dead++;
            await firestore(
              accessToken,
              `${documents}/pushTokens/${name.split('/').pop()}`,
              { method: 'DELETE' }
            );
            break;
          } else if (outcome.startsWith('rejected')) {
            counts.rejected++;
            console.error(`Notification ${outcome}`);
          } else {
            counts.failed++;
            console.error(`Notification ${outcome}`);
          }
        }
      }
    } finally {
      for (const session of sessions) session.close();
    }
    if (counts.failed && !counts.sent)
      throw new Error(
        `${counts.failed} notification(s) failed and none were sent; the batch was not marked as announced.`
      );
    summary = `Sent ${counts.sent} notification(s) to ${devices.length} device(s); removed ${counts.dead} stale token(s); ${counts.rejected} rejected; ${counts.failed} failed.`;
  }

  if (!testIds.length)
    await firestore(accessToken, `${documents}/pushState/catalog`, {
      method: 'PATCH',
      body: JSON.stringify({
        fields: {
          ...(batches.doubles && {
            announced: { stringValue: batches.doubles.addedAt },
          }),
          ...(batches.singles && {
            announcedSingles: { stringValue: batches.singles.addedAt },
          }),
        },
      }),
    });
  return summary;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(await notifyNewTeams());
}
