import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  baseForm,
  browsePokemon,
  formId,
  isMegaSpecies,
  lookAlikeId,
  pokemonId,
} from '../src/lib/pokemon-names.ts';
import { isRosterLegal } from '../src/lib/rosters.ts';

test('pokemonId keeps every saved id except the one named move', () => {
  const saved = JSON.parse(
    readFileSync(
      new URL('./fixtures/pokemon-ids.json', import.meta.url),
      'utf8'
    )
  );
  const moved = { 'Meowstic-M-Mega': 'meowstic' };
  for (const [name, id] of Object.entries(saved))
    assert.equal(pokemonId(name), moved[name] ?? id, name);
});

test('formId joins spellings of one battle form and keeps Megas apart', () => {
  for (const name of ['Aegislash', 'Aegislash-Shield', 'aegislash shield'])
    assert.equal(formId(name), 'aegislashshield', name);
  assert.notEqual(formId('Charizard-Mega-Y'), formId('Charizard-Mega-X'));
});

test('pokemonId names each Pokémon by its non-Mega form', () => {
  for (const [id, names] of [
    [
      'floetteeternal',
      ['Floette-Eternal', 'Floette-Eternal-Mega', 'Floette-Mega'],
    ],
    ['aegislash', ['Aegislash', 'Aegislash-Shield', 'Aegislash-Blade']],
    ['meowstic', ['Meowstic', 'Meowstic-Mega', 'Meowstic-M-Mega']],
    ['meowsticf', ['Meowstic-F', 'Meowstic-F-Mega']],
    ['maushold', ['Maushold-Four']],
  ])
    for (const name of names) assert.equal(pokemonId(name), id, name);
});

test('display, holder and look-alike names', () => {
  assert.equal(browsePokemon('Meowstic-M-Mega'), 'Meowstic');
  assert.equal(baseForm('Tatsugiri-Droopy-Mega'), 'Tatsugiri-Droopy');
  assert.equal(lookAlikeId('vivillonpokeball'), 'vivillon');
  assert.equal(isMegaSpecies('Charizard Mega Y'), true);
  assert.equal(isRosterLegal('Meowstic-M-Mega', 'M-D'), true);
  assert.equal(isRosterLegal('Meowstic-F-Mega', 'M-D'), true);
});
