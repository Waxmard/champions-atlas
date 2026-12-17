import assert from 'node:assert/strict';
import test from 'node:test';
import { customRulesExcerpt } from '../scripts/flag-custom-rules.mjs';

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
