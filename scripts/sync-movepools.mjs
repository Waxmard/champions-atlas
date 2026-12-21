import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Generations } from '@smogon/calc/dist/data/index.js';
import { normalize } from '../src/lib/catalog.ts';
import { baseForm, lookAlikeId } from '../src/lib/pokemon-names.ts';
import { rosterRegulations } from '../src/lib/rosters.ts';

const output = resolve('src/lib/data/movepools.json');
const rosterFiles = rosterRegulations.map((regulation) =>
  resolve(`scripts/data/champions-${regulation.toLowerCase()}.json`)
);
const ifMissing = process.argv.includes('--if-missing');

async function rosterIds() {
  const names = new Set();
  for (const file of rosterFiles) {
    const data = JSON.parse(await readFile(file, 'utf8'));
    for (const entry of Object.values(data.pokemon).flat()) names.add(entry);
    for (const entry of Object.keys(data.megas ?? {})) names.add(entry);
  }
  for (const sp of Generations.get(0).species) names.add(sp.id);
  return [...names];
}

async function main() {
  if (ifMissing) {
    const existing = await readFile(output, 'utf8')
      .then((raw) => JSON.parse(raw))
      .catch(() => null);
    if (
      Array.isArray(existing?.moves?.rotomwash) &&
      existing.moves.rotomwash.length > 1 &&
      Array.isArray(existing?.abilities?.abomasnow) &&
      existing.moves.clawitzer?.includes('Terrain Pulse') &&
      existing.moves.heatran?.includes('Magma Storm') &&
      existing.moves.gholdengo?.includes('Surf') &&
      existing.abilities.gengar?.length === 1 &&
      existing?.text?.move?.ironhead?.startsWith('20%') &&
      typeof existing.text.ability?.intimidate === 'string' &&
      typeof existing.text.item?.lifeorb === 'string'
    ) {
      console.log('[movepools] using existing file');
      return;
    }
  }
  const { Dex } = await import('@pkmn/dex');
  const Champions = await import('@pkmn/mods/champions');
  const dex = Dex.forGen(9);
  const champions = Dex.mod('champions', Champions);
  const gen0 = Generations.get(0);
  const moves = {};
  const abilities = {};
  let skipped = 0;
  let moveCount = 0;
  for (const name of await rosterIds()) {
    const canonicalId = lookAlikeId(
      name === 'aegislashboth' ? 'aegislash' : name
    );
    const visited = new Set();
    let cur = dex.species.get(canonicalId);
    while (
      cur?.exists &&
      !visited.has(cur.id) &&
      !Champions.Learnsets[cur.id]?.learnset
    ) {
      visited.add(cur.id);
      cur = dex.species.get(cur.changesFrom || cur.baseSpecies);
    }
    const moveNames = [];
    for (const id of Object.keys(
      Champions.Learnsets[cur?.id]?.learnset ?? {}
    )) {
      const move = gen0.moves.get(id);
      if (move) moveNames.push(move.name);
    }
    if (moveNames.length) {
      moves[name] = moveNames.sort((a, b) => a.localeCompare(b));
      moveCount += moves[name].length;
    } else {
      skipped++;
    }

    if (dex.species.get(canonicalId)?.exists) {
      const abilityNames = new Set();
      const relId = normalize(baseForm(canonicalId));
      for (const abs of [
        dex.species.get(relId)?.abilities,
        gen0.species.get(relId)?.abilities,
      ]) {
        for (const ab of Object.values(abs ?? {})) {
          if (ab) abilityNames.add(ab);
        }
      }
      if (abilityNames.size) {
        abilities[name] = [...abilityNames].sort((a, b) => a.localeCompare(b));
      }
    }
  }
  const effects = (entries, lookup) =>
    Object.fromEntries(
      [...entries]
        .map(({ id }) => [id, lookup.get(id).shortDesc])
        .filter(([, effect]) => effect)
        .map(([id, effect]) => [id, effect.replaceAll('Pokemon', 'Pokémon')])
    );
  const text = {
    ability: effects(gen0.abilities, champions.abilities),
    item: effects(gen0.items, champions.items),
    move: effects(gen0.moves, champions.moves),
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ moves, abilities, text }) + '\n');
  console.log(
    `[movepools] ${Object.keys(moves).length} species, ${moveCount} moves, ${Object.keys(abilities).length} ability sets` +
      (skipped ? `, ${skipped} skipped` : '')
  );
}

await main();
