import assert from 'node:assert/strict';
import test from 'node:test';
import { championsItems } from '../src/lib/battle-forms.ts';
import { pokemonId } from '../src/lib/catalog.ts';
import { speciesId } from '../src/lib/pokemon-names.ts';
import {
  isRosterLegal,
  rosterRegulations,
  rosterSpecies,
} from '../src/lib/rosters.ts';

test('speciesId keeps every stored roster and Mega id except Meowstic Megas', () => {
  const names = new Set(rosterRegulations.flatMap(rosterSpecies));
  for (const item of championsItems)
    for (const [base, mega] of Object.entries(item.megaStone ?? {}))
      names.add(base).add(mega);
  for (const name of names)
    assert.equal(
      speciesId(name),
      /^Meowstic-[MF]-Mega$/.test(name) ? 'meowstic' : pokemonId(name),
      name
    );
});

test('speciesId joins battle forms with their species', () => {
  for (const name of [
    'Floette-Eternal',
    'Floette-Eternal-Mega',
    'Floette-Mega',
  ])
    assert.equal(speciesId(name), 'floetteeternal', name);
  for (const name of ['Aegislash', 'Aegislash-Shield', 'Aegislash-Blade'])
    assert.equal(speciesId(name), 'aegislash', name);
  assert.equal(speciesId('Maushold-Four'), 'maushold');
  assert.equal(isRosterLegal('Meowstic-M-Mega', 'M-D'), true);
});
