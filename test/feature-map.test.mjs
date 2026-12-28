import assert from 'node:assert/strict';
import test from 'node:test';
import { checkFeatureMap } from '../scripts/check-feature-map.mjs';

const source =
  '<Button aria-label="Wishlist" />\n<Button>\n  Clear filters\n</Button>\n<input id="pokepaste-link" />\n<span>{`Remove ${name}`}</span>';

test('a map that matches the source passes', () => {
  const readme =
    '- [browse](browse.md): filters\n\n## Source map\n\n- `Modal.svelte`, `routes/+page.svelte` → [browse](browse.md)';
  const features = {
    'browse.md':
      'click `aria/Wishlist`\nclick `aria/Clear filters`\nfill `#pokepaste-link`\nopen `/wishlist#import-pokepaste`',
  };
  assert.deepEqual(
    checkFeatureMap({
      readme,
      features,
      source,
      sources: ['Modal.svelte', 'routes/+page.svelte'],
    }),
    []
  );
});

test('a collapsed section written as an aria label is reported', () => {
  assert.deepEqual(
    checkFeatureMap({
      readme: '- [help](help.md): Help',
      features: { 'help.md': 'click `aria/Glossary`' },
      source: '<Disclosure label="Glossary" class="mt-3">',
      sources: [],
    }),
    [
      'help.md: "Glossary" is a collapsed section, which aria/ never matches: click its <summary> by CSS',
    ]
  );
});

test('unlisted files, dangling links, missing labels and ids are reported', () => {
  const readme =
    '- [browse](browse.md): filters\n- [gone](gone.md): removed\n\n## Source map\n\n- `ModalFooter.svelte` → [browse](browse.md)';
  const features = {
    'browse.md': 'click `aria/Clear`\nfill `#paste-link`',
    'extra.md': 'click `aria/Wishlist`',
  };
  assert.deepEqual(
    checkFeatureMap({
      readme,
      features,
      source,
      sources: ['Modal.svelte', 'routes/teams/[id]/+page.svelte'],
    }),
    [
      'features/README.md does not list extra.md: add it to the index',
      'features/README.md links gone.md, which does not exist: remove the entry or restore the file',
      'features/README.md does not map Modal.svelte: add it to the source map with the feature file to drive',
      'features/README.md does not map routes/teams/[id]/+page.svelte: add it to the source map with the feature file to drive',
      'features/README.md maps ModalFooter.svelte, which does not exist: remove it or fix the path',
      'browse.md: label "Clear" is not in src: update the feature file to the current label, or drive that control from tab.observe()',
      'browse.md: id "paste-link" is not in src: update the feature file to the current id, or drive that control by label',
    ]
  );
});
