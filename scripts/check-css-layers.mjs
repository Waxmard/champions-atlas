import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const allowed =
  /^@(?:import|plugin|custom-variant|theme|utility)\b|^@layer (?:base|utilities\.app)$/;
const cssFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? cssFiles(join(dir, entry.name))
      : entry.name.endsWith('.css')
        ? [join(dir, entry.name)]
        : []
  );
// ponytail: counts braces instead of parsing CSS, so a brace inside a string miscounts. Switch to postcss if that happens.
const errors = [];
for (const file of cssFiles('src')) {
  const text = readFileSync(file, 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    (comment) => comment.replace(/[^\n]/g, ' ')
  );
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '}') {
      depth--;
      if (depth === 0) start = index + 1;
    } else if (char === '{' || (char === ';' && depth === 0)) {
      if (depth === 0) {
        const prelude = text.slice(start, index).trim().replace(/\s+/g, ' ');
        if (prelude && !allowed.test(prelude)) {
          const offset = start + text.slice(start, index).search(/\S/);
          const line = text.slice(0, offset).split('\n').length;
          errors.push(
            `${file}:${line}: "${prelude}" is outside the project layer. Move it into "@layer utilities.app" (it beats daisyUI and loses to Tailwind utilities); element defaults go in "@layer base".`
          );
        }
      }
      if (char === '{') depth++;
      else start = index + 1;
    }
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('css-layers OK');
