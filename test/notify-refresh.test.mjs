import assert from 'node:assert/strict';
import test from 'node:test';
import { adminDevices, refreshAlert } from '../scripts/notify-refresh.mjs';

test('refreshAlert says what happened to the catalog and names the failed sources', () => {
  const sources = ['Victory Road', '@CybertronVGC'];
  const stale = 'No fresh data from Victory Road, @CybertronVGC.';
  assert.deepEqual(
    refreshAlert({ published: false, failed: true, sources: [] }),
    {
      title: 'Catalog refresh failed',
      body: 'The previous catalog is still in use.',
    }
  );
  assert.deepEqual(refreshAlert({ published: false, failed: true, sources }), {
    title: 'Catalog refresh failed',
    body: `The previous catalog is still in use. ${stale}`,
  });
  assert.deepEqual(
    refreshAlert({ published: true, failed: true, sources: [] }),
    {
      title: 'New-team notifications failed',
      body: 'The catalog was updated.',
    }
  );
  assert.deepEqual(refreshAlert({ published: true, failed: false, sources }), {
    title: 'Catalog updated with some old data',
    body: stale,
  });
  assert.deepEqual(
    refreshAlert({ published: true, failed: false, sources: [] }),
    { title: 'Catalog alert test', body: 'Refresh alerts reach this phone.' }
  );
});

test('adminDevices keeps only devices signed in to a listed account', () => {
  const device = (name, uid) => ({
    name,
    fields: { uid: { stringValue: uid } },
  });
  const devices = [
    device('phone', 'owner'),
    device('tablet', 'owner'),
    device('friend', 'second'),
    device('stranger', 'other'),
    { name: 'no-fields' },
  ];
  const names = (adminUids) =>
    adminDevices(devices, adminUids).map(({ name }) => name);
  assert.deepEqual(names('owner'), ['phone', 'tablet']);
  assert.deepEqual(names(' owner , second,'), ['phone', 'tablet', 'friend']);
  assert.deepEqual(names('own'), []);
  assert.deepEqual(names(' , '), []);
});
