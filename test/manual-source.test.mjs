import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  hasRepeatedItem,
  isLowDataTeam,
} from '../scripts/catalog-payloads.mjs';
import { teamEligibilityError } from '../scripts/champions-eligibility.mjs';
import {
  manualEntries,
  manualPaste,
  manualTeam,
} from '../scripts/manual-source.mjs';
import { mcItems, mcPokemon, pasteText } from './fixtures/catalog-import.mjs';

const entry = {
  id: 'vio-abc',
  name: 'Zangoose team',
  regulation: 'M-C',
  format: 'singles',
  publishedAt: '2026-11-20',
  sourceName: 'Vio',
  sourceUrl: 'https://www.youtube.com/@viosworld',
  link: 'https://www.youtube.com/watch?v=eD8qXNX0ruM',
  replicaCode: 'BHE829WHUU',
};

test('builds a singles team from a video with no paste', () => {
  const team = manualTeam(entry, pasteText(mcPokemon, mcItems));
  assert.equal(team.id, 'manual-vio-abc');
  assert.equal(team.format, 'singles');
  assert.equal(team.pasteUrl, '');
  assert.equal(team.replicaCode, 'BHE829WHUU');
  assert.equal(team.publishedAt, '2026-11-20');
  assert.deepEqual(team.reports, [
    { event: 'Vio collection', rank: '', sourceUrl: entry.sourceUrl },
    {
      event: 'Vio video',
      rank: '',
      sourceUrl: entry.link,
      videoTitle: 'Zangoose team',
    },
  ]);
  assert.equal(teamEligibilityError(team), null);
});

test('builds a doubles team from a post', () => {
  const team = manualTeam(
    {
      ...entry,
      format: 'doubles',
      sourceName: 'Poster',
      sourceUrl: 'https://x.com/poster',
      link: 'https://x.com/poster/status/1',
      replicaCode: undefined,
    },
    pasteText(mcPokemon, mcItems)
  );
  assert.equal('format' in team, false);
  assert.equal(team.replicaCode, null);
  assert.deepEqual(
    team.reports.map(({ event }) => event),
    ['Poster collection', 'Poster post']
  );
  assert.equal('videoTitle' in team.reports[1], false);
});

test('every listed manual team is complete and legal', () => {
  for (const item of manualEntries) {
    const team = manualTeam(item, manualPaste(item));
    assert.equal(teamEligibilityError(team), null, item.id);
    assert.equal(
      isLowDataTeam(team),
      false,
      `${item.id} lacks an item, an ability or four moves`
    );
    assert.equal(hasRepeatedItem(team), false, `${item.id} repeats an item`);
  }
});

test('rejects invalid and duplicate manual rows at load', () => {
  const load = (teams) => {
    const path = join(mkdtempSync(join(tmpdir(), 'manual-')), 'teams.json');
    writeFileSync(path, JSON.stringify({ teams }));
    return spawnSync(
      process.execPath,
      ['--input-type=module', '-e', "import './scripts/manual-source.mjs';"],
      { env: { ...process.env, MANUAL_TEAMS: path }, encoding: 'utf8' }
    ).stderr;
  };
  assert.match(
    load([{ ...entry, link: 'http://x.com/a' }]),
    /vio-abc: invalid link/
  );
  assert.match(load([entry, entry]), /duplicate team id/);
});
