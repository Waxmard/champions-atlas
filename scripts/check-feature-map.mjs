import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function checkFeatureMap({ readme, features, source, sources }) {
  const errors = [];
  const linked = [...readme.matchAll(/\(([^)\s]+\.md)\)/g)].map(
    (match) => match[1]
  );
  for (const file of Object.keys(features))
    if (!linked.includes(file))
      errors.push(
        `features/README.md does not list ${file}: add it to the index`
      );
  for (const file of linked)
    if (!(file in features))
      errors.push(
        `features/README.md links ${file}, which does not exist: remove the entry or restore the file`
      );
  const sourceMap =
    readme
      .split(/^## /m)
      .find((section) => section.startsWith('Source map\n')) ?? '';
  const mapped = sourceMap
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .flatMap((line) =>
      [...line.split('→')[0].matchAll(/`([^`]+)`/g)].map((match) => match[1])
    );
  for (const file of sources)
    if (!mapped.includes(file))
      errors.push(
        `features/README.md does not map ${file}: add it to the source map with the feature file to drive`
      );
  for (const file of mapped)
    if (!sources.includes(file))
      errors.push(
        `features/README.md maps ${file}, which does not exist: remove it or fix the path`
      );
  const collapsed = new Set(
    [...source.matchAll(/<Disclosure\s+label="([^"]+)"/g)].map(
      (match) => match[1]
    )
  );
  for (const [file, text] of Object.entries(features)) {
    for (const [, label] of text.matchAll(/`aria\/([^`]+)`/g)) {
      if (collapsed.has(label)) {
        errors.push(
          `${file}: "${label}" is a collapsed section, which aria/ never matches: click its <summary> by CSS`
        );
        continue;
      }
      if (
        !new RegExp(`["'\`>]\\s*${escapeRegExp(label)}\\s*["'\`<]`).test(source)
      )
        errors.push(
          `${file}: label "${label}" is not in src: update the feature file to the current label, or drive that control from tab.observe()`
        );
    }
    for (const [, id] of text.matchAll(/`#([A-Za-z][\w-]*)`/g))
      if (!source.includes(`id="${id}"`))
        errors.push(
          `${file}: id "${id}" is not in src: update the feature file to the current id, or drive that control by label`
        );
  }
  return errors;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const featuresDir = join(
    rootDir,
    '.agents/skills/verify-champions-atlas/features'
  );
  if (!existsSync(featuresDir)) {
    console.error(
      'features directory missing: .agents/skills/verify-champions-atlas/features'
    );
    process.exitCode = 1;
  } else {
    const features = {};
    for (const file of readdirSync(featuresDir))
      if (file.endsWith('.md') && file !== 'README.md')
        features[file] = readFileSync(join(featuresDir, file), 'utf8');
    const srcDir = join(rootDir, 'src');
    const files = readdirSync(srcDir, { recursive: true });
    const source = files
      .filter((file) => file.endsWith('.svelte') || file.endsWith('.ts'))
      .map((file) => readFileSync(join(srcDir, file), 'utf8'))
      .join('\n');
    const sources = files
      .filter((file) => /^(lib\/components|routes)\/.*\.svelte$/.test(file))
      .map((file) => file.replace(/^lib\/components\//, ''));
    const readmePath = join(featuresDir, 'README.md');
    const readme = existsSync(readmePath)
      ? readFileSync(readmePath, 'utf8')
      : '';
    const errors = checkFeatureMap({ readme, features, source, sources });
    for (const error of errors) console.error(error);
    if (errors.length) process.exitCode = 1;
  }
}
