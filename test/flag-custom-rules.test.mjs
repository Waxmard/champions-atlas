import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  customRulesExcerpt,
  flaggedTournaments,
} from '../scripts/flag-custom-rules.mjs';

test('custom rules excerpt flags rule wording and ignores scripts and conduct rules', () => {
  assert.match(
    customRulesExcerpt(
      '<p>Special rule: Top 10 highest used Pokémon will be banned in this tournament.</p>'
    ),
    /Special rule/
  );
  assert.match(
    customRulesExcerpt(
      '<p>all pokemon pictured above are &quot;restricted&quot; to just 2 max per team</p>'
    ),
    /"restricted"/
  );
  assert.equal(
    customRulesExcerpt(
      '<script>special rules</script><p>Repeated offenses will result in a ban from all future tours. All alt accounts, if discovered, will be banned with no process to appeal.</p>'
    ),
    null
  );
});

test('flagged tournaments skip clean and reviewed-standard ids and tolerate bad files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'custom-rules-'));
  try {
    const path = join(dir, 'checked.json');
    await writeFile(path, JSON.stringify({ a: true, b: false, c: true }));
    assert.deepEqual(await flaggedTournaments(path, { c: 'Reviewed Cup' }), [
      'a',
    ]);
    assert.deepEqual(
      await flaggedTournaments(join(dir, 'missing.json'), {}),
      []
    );
    await writeFile(path, '[]');
    assert.deepEqual(await flaggedTournaments(path, {}), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
