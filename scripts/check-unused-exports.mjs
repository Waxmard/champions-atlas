import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name === 'data'
        ? []
        : walk(join(dir, entry.name))
      : [join(dir, entry.name)]
  );
const files = [
  ...walk('src').filter((file) => /\.(ts|svelte)$/.test(file)),
  ...walk('scripts').filter((file) => file.endsWith('.mjs')),
  ...walk('test').filter((file) => file.endsWith('.mjs')),
  'vite.config.ts',
];
const texts = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
const declaration =
  /^export\s+(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
// ponytail: counts name mentions as text, so a same-named property or local hides an unused export, and `export { a }` lists are not read. Switch to knip if that bites.
const errors = [];
for (const [file, text] of texts) {
  if (!file.startsWith('src/lib/') || !file.endsWith('.ts')) continue;
  for (const [, name] of text.matchAll(declaration)) {
    const mention = new RegExp(
      `(?<![\\w$])${name.replaceAll('$', '\\$')}(?![\\w$])`,
      'g'
    );
    const count = (value) => value.match(mention)?.length ?? 0;
    let source = 0;
    let tests = 0;
    for (const [other, otherText] of texts) {
      if (other === file) continue;
      if (other.startsWith('test/')) tests += count(otherText);
      else source += count(otherText);
    }
    if (source) continue;
    if (!tests)
      errors.push(
        `${file}: ${name} is not used outside this file. Remove "export", or delete it if this file does not use it either.`
      );
    else if (count(text) === 1)
      errors.push(
        `${file}: only tests use ${name}. Delete it with its tests, switch the tests to the function the app calls, or move it to test/fixtures/.`
      );
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('unused-exports OK');
