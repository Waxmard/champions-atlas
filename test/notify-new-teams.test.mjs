import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { deliver } from '../scripts/push-delivery.mjs';
import {
  devicePrefs,
  devicePushes,
  dueFormats,
  newTeamsAlert,
  pokemonAlert,
} from '../scripts/notify-new-teams.mjs';

const report = (event, rank = '', sourceUrl = '') => ({
  event,
  rank,
  sourceUrl,
});
const team = (id, reports, regulation = 'M-C', members = []) => ({
  id,
  regulation,
  reports,
  members,
});
const bundle = (teams, ids = teams.map(({ id }) => id)) => ({
  currentRegulation: 'M-C',
  teams,
  latestBatch: { addedAt: '2026-11-13T14:17:00.000Z', ids },
});
const regional = report('Louisville Regional 2027', '1st');
const channel = report(
  'CybertronVGC collection',
  '',
  'https://www.youtube.com/@CybertronVGC'
);

test('newTeamsAlert counts the latest batch in the current regulation and names its sources', () => {
  assert.equal(
    newTeamsAlert({ currentRegulation: 'M-C', teams: [team('a', [])] }),
    null
  );
  assert.equal(newTeamsAlert(bundle([team('old', [regional], 'M-B')])), null);
  assert.deepEqual(
    newTeamsAlert(bundle([team('a', [report('Poch.ms collection')])])),
    {
      title: '1 new Reg M-C doubles team',
      body: 'Tap to see them',
      path: '?new=1&format=doubles',
    }
  );
  assert.deepEqual(
    newTeamsAlert(
      bundle(
        [
          team('a', [regional]),
          team('b', [regional]),
          team('c', [channel, regional]),
          team('d', [report('Nice Regional 2027', 'Top 8')]),
          team('e', [report('Local Tour', '2nd')]),
          team('f', [report('Poch.ms collection')]),
          team('g', [regional], 'M-B'),
          team('h', [regional]),
        ],
        ['a', 'b', 'c', 'd', 'e', 'f', 'g']
      )
    ),
    {
      title: '6 new Reg M-C doubles teams',
      body: 'Louisville Regional 2027, CybertronVGC, Nice Regional 2027 and 1 more',
      path: '?new=1&format=doubles',
    }
  );
});

test('newTeamsAlert covers open regulations and names the teams own regulation', () => {
  const batch = (teams) => ({ ...bundle(teams), currentRegulation: 'M-D' });
  const old = [team('a', [], 'M-C'), team('b', [], 'M-C')];
  assert.equal(
    newTeamsAlert(batch(old), true, 'doubles', ['M-C']).title,
    '2 new Reg M-C doubles teams'
  );
  assert.equal(newTeamsAlert(batch(old), true, 'doubles', []), null);
  assert.equal(
    newTeamsAlert(
      batch([team('a', [], 'M-D'), team('b', [], 'M-C')]),
      true,
      'doubles',
      ['M-C']
    ).title,
    '2 new doubles teams'
  );
});

const members = (names, spread) =>
  Array.from({ length: 6 }, (_, index) => ({
    pokemon: names[index % names.length],
    item: null,
    ability: null,
    moves: [],
    nature: null,
    spread,
  }));

test('pokemonAlert, the EV toggle and devicePrefs work per device', () => {
  const complete = '32 HP / 32 Atk / 2 Spe';
  const teams = [
    team(
      'a',
      [regional],
      'M-C',
      members(['Incineroar', 'Rillaboom'], complete)
    ),
    team('b', [channel], 'M-C', members(['Charizard-Mega-Y'], null)),
    team('c', [regional], 'M-B', members(['Incineroar'], complete)),
    team('d', [regional], 'M-C', members(['Incineroar'], complete)),
  ];
  const batch = bundle(teams, ['a', 'b', 'c']);
  const watched = ['Charizard', 'Incineroar', 'Rillaboom', 'Tornadus'];
  assert.deepEqual(pokemonAlert(batch, watched), {
    title: '2 new doubles teams with Charizard, Incineroar and 1 more',
    body: 'Louisville Regional 2027 and CybertronVGC',
    path: '?new=1&format=doubles',
  });
  assert.deepEqual(pokemonAlert(batch, watched, false), {
    title: '1 new doubles team with Incineroar and Rillaboom',
    body: 'Louisville Regional 2027',
    path: '?new=1&format=doubles',
  });
  assert.equal(pokemonAlert(batch, ['Tornadus']), null);
  const single = new URLSearchParams(
    pokemonAlert(batch, ['Charizard']).path.slice(1)
  );
  assert.equal(single.get('new'), '1');
  assert.equal(single.get('format'), 'doubles');
  assert.deepEqual(single.getAll('member'), ['["Charizard","","",""]']);
  assert.deepEqual(newTeamsAlert(batch, false), {
    title: '1 new Reg M-C doubles team',
    body: 'Louisville Regional 2027',
    path: '?new=1&format=doubles',
  });
  assert.deepEqual(devicePrefs(), {
    newTeams: true,
    newTeamsWithoutEvs: true,
    pokemon: [],
    pokemonWithoutEvs: true,
    formats: ['doubles', 'singles'],
  });
  assert.deepEqual(
    devicePrefs({
      newTeams: { booleanValue: false },
      pokemon: {
        arrayValue: {
          values: [{ stringValue: 'Incineroar' }, { integerValue: '7' }],
        },
      },
      pokemonWithoutEvs: { booleanValue: false },
    }),
    {
      newTeams: false,
      newTeamsWithoutEvs: true,
      pokemon: ['Incineroar'],
      pokemonWithoutEvs: false,
      formats: ['doubles', 'singles'],
    }
  );
  assert.deepEqual(devicePrefs({ doubles: { booleanValue: false } }).formats, [
    'singles',
  ]);
});

test('dueFormats announces each format batch once', () => {
  const batches = {
    doubles: { addedAt: 'd1' },
    singles: { addedAt: 's1' },
  };
  const state = (fields) => ({
    fields: Object.fromEntries(
      Object.entries(fields).map(([key, value]) => [
        key,
        { stringValue: value },
      ])
    ),
  });
  assert.deepEqual(dueFormats(batches, null), ['doubles', 'singles']);
  assert.deepEqual(dueFormats(batches, state({ announced: 'd1' })), [
    'singles',
  ]);
  assert.deepEqual(
    dueFormats(batches, state({ announced: 'd1', announcedSingles: 's1' })),
    []
  );
  assert.deepEqual(
    dueFormats({ doubles: batches.doubles }, state({ announced: 'd0' })),
    ['doubles']
  );
});

const both = {
  ...bundle(
    [
      team('d', [regional], 'M-C', members(['Incineroar'], null)),
      {
        ...team(
          's',
          [report('Poch.ms collection')],
          'M-C',
          members(['Incineroar'], null)
        ),
        format: 'singles',
      },
    ],
    ['d']
  ),
  singlesBatch: { addedAt: '2026-11-14T00:00:00.000Z', ids: ['s'] },
};

test('alerts read their own format batch and name the format', () => {
  assert.equal(
    newTeamsAlert(both, true, 'singles').title,
    '1 new Reg M-C singles team'
  );
  assert.equal(newTeamsAlert(both).title, '1 new Reg M-C doubles team');
  assert.equal(
    pokemonAlert(both, ['Incineroar'], true, 'singles').title,
    '1 new singles team with Incineroar'
  );
  assert.equal(
    pokemonAlert(both, ['Incineroar']).title,
    '1 new doubles team with Incineroar'
  );
});

test('devicePushes sends every due format the device has on, whatever its battle format', () => {
  const collapseIds = (pushes) => pushes.map(([collapseId]) => collapseId);
  const pushes = devicePushes(both, devicePrefs(), ['doubles', 'singles']);
  assert.deepEqual(collapseIds(pushes), [
    'catalog-new-teams',
    'catalog-new-teams-singles',
  ]);
  assert.deepEqual(
    pushes.map(([, alert]) => alert.title),
    ['1 new Reg M-C doubles team', '1 new Reg M-C singles team']
  );
  assert.deepEqual(
    collapseIds(
      devicePushes(both, devicePrefs({ format: { stringValue: 'singles' } }), [
        'doubles',
      ])
    ),
    ['catalog-new-teams']
  );
  assert.deepEqual(
    collapseIds(
      devicePushes(both, devicePrefs({ doubles: { booleanValue: false } }), [
        'doubles',
        'singles',
      ])
    ),
    ['catalog-new-teams-singles']
  );
  assert.deepEqual(
    collapseIds(
      devicePushes(
        both,
        { ...devicePrefs(), newTeams: false, pokemon: ['Incineroar'] },
        ['doubles', 'singles']
      )
    ),
    ['catalog-pokemon-teams', 'catalog-pokemon-teams-singles']
  );
});

const apns = (
  status,
  reason = '',
  body = reason && JSON.stringify({ reason })
) => ({
  request() {
    const request = new EventEmitter();
    request.setEncoding = () => {};
    request.end = () =>
      queueMicrotask(() => {
        request.emit('response', { ':status': status });
        if (body) request.emit('data', body);
        request.emit('end');
      });
    return request;
  },
});

test('deliver maps APNs replies to sent, dead, rejected, or failed', async () => {
  const outcome = (...sessions) => deliver(sessions, 'bearer x', 'token', '{}');
  assert.equal(await outcome(apns(200)), 'sent');
  assert.equal(await outcome(apns(410, 'Unregistered')), 'dead');
  assert.equal(await outcome(apns(400, 'BadDeviceToken'), apns(200)), 'sent');
  assert.equal(
    await outcome(apns(400, 'BadDeviceToken'), apns(400, 'BadDeviceToken')),
    'dead'
  );
  assert.equal(
    await outcome(apns(400, 'DeviceTokenNotForTopic')),
    'rejected: 400 DeviceTokenNotForTopic'
  );
  assert.equal(
    await outcome(apns(403, 'InvalidProviderToken')),
    'failed: 403 InvalidProviderToken'
  );
  assert.equal(
    await outcome(apns(429, 'TooManyRequests')),
    'failed: 429 TooManyRequests'
  );
  assert.equal(
    await outcome(apns(502, '', '<html>Bad Gateway</html>')),
    'failed: 502 <html>Bad Gateway</html>'
  );
});
