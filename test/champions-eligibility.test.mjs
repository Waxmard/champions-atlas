import assert from 'node:assert/strict';
import test from 'node:test';
import {
  admitSourceTeams,
  eligibilitySourceTexts,
  rejectIneligibleTeam,
  settleRegulation,
  teamEligibilityError,
} from '../scripts/champions-eligibility.mjs';
import {
  battleSpecies,
  championsStat,
  moveSummary,
  resolveBattleForm,
} from '../src/lib/battle-forms.ts';

const baseline = [
  'Venusaur',
  'Charizard',
  'Blastoise',
  'Pikachu',
  'Dragonite',
  'Mimikyu',
];
const team = (regulation, pokemon = baseline) => ({
  regulation,
  members: pokemon.map((member) =>
    typeof member === 'string'
      ? { pokemon: member, item: null, ability: null }
      : member
  ),
});
const withFirst = (regulation, member) =>
  team(regulation, [member, ...baseline.slice(1)]);

test('catalog admission excludes only the identified event and counts its reason', () => {
  const valid = team('M-C');
  const eventId = 'poch-tournament-6ab431f2e905c1db68748c9c-';
  const excluded = [{ id: `${eventId}1` }];
  assert.equal(
    teamEligibilityError({ ...valid, ...excluded[0] }),
    'Excluded catalog event.'
  );
  assert.equal(teamEligibilityError({ ...valid, id: `${eventId}0` }), null);

  assert.equal(
    teamEligibilityError(null),
    'Regulation missing: team is malformed.'
  );
  const reasons = [];
  const noteReason = (reason) => reasons.push(reason);
  assert.equal(
    rejectIneligibleTeam('Fixture', { ...valid, ...excluded[0] }, noteReason),
    true
  );
  const ineligible = withFirst('M-C', 'Brute Bonnet');
  assert.equal(rejectIneligibleTeam('Fixture', ineligible, noteReason), true);
  assert.equal(rejectIneligibleTeam('Fixture', valid, noteReason), false);
  assert.deepEqual(reasons, ['excluded_event', 'ineligible_species']);
});

test('checked-in snapshots retain every official roster row and Mega entry', () => {
  const snapshots = eligibilitySourceTexts.map((source) => JSON.parse(source));
  assert.deepEqual(
    snapshots.map((snapshot) => [
      Object.keys(snapshot.pokemon).length,
      Object.keys(snapshot.megas).length,
    ]),
    [
      [213, 60],
      [235, 76],
      [262, 82],
      [288, 88],
    ]
  );
  assert.equal(
    snapshots[0].pokemon['0666-018'].includes('vivillonpokeball'),
    false
  );
  assert.deepEqual(snapshots[0].pokemon['0670-005'], ['floetteeternal']);
  assert.equal(snapshots[0].megas.floettemega, '0670-005');
  assert.deepEqual(
    [snapshots[2].pokemon['0931-000'], snapshots[2].pokemon['0931-002']],
    [['squawkabilly'], ['squawkabilly']]
  );
});

test('regulation rosters and Mega additions are exact', () => {
  assert.equal(teamEligibilityError(withFirst('M-C', 'Squawkabilly')), null);
  assert.match(
    teamEligibilityError(withFirst('M-A', 'Squawkabilly')),
    /Squawkabilly/
  );

  const mawileMega = { pokemon: 'Mawile', item: 'Mawilite', ability: null };
  assert.match(teamEligibilityError(withFirst('M-A', mawileMega)), /Mawile/);
  assert.equal(teamEligibilityError(withFirst('M-B', mawileMega)), null);

  const lucarioMegaZ = {
    pokemon: 'Lucario',
    item: 'Lucarionite Z',
    ability: null,
  };
  assert.match(
    teamEligibilityError(withFirst('M-B', lucarioMegaZ)),
    /Lucario-Mega-Z/
  );
  assert.equal(teamEligibilityError(withFirst('M-C', lucarioMegaZ)), null);

  for (const pokemon of ['Brute Bonnet', 'Iron Bundle'])
    assert.match(
      teamEligibilityError(withFirst('M-C', pokemon)),
      new RegExp(pokemon)
    );
});

test('Maushold family forms follow their official regulation-specific IDs', () => {
  for (const regulation of ['M-A', 'M-B']) {
    assert.equal(teamEligibilityError(withFirst(regulation, 'Maushold')), null);
    assert.match(
      teamEligibilityError(withFirst(regulation, 'Maushold-Four')),
      /Maushold-Four/
    );
  }
  assert.equal(teamEligibilityError(withFirst('M-C', 'Maushold-Four')), null);
  assert.match(teamEligibilityError(withFirst('M-C', 'Maushold')), /Maushold/);
});

test('explicit Mega identities use their underlying official roster rows', () => {
  for (const pokemon of [
    'Meowstic-Mega',
    'Meowstic-M-Mega',
    'Meowstic-F-Mega',
    'Floette-Eternal-Mega',
  ])
    assert.equal(
      teamEligibilityError(withFirst('M-A', pokemon)),
      null,
      pokemon
    );

  assert.match(
    teamEligibilityError(withFirst('M-A', 'Mawile-Mega')),
    /Mawile-Mega/
  );
  assert.equal(teamEligibilityError(withFirst('M-B', 'Mawile-Mega')), null);
  assert.match(
    teamEligibilityError(withFirst('M-B', 'Lucario-Mega-Z')),
    /Lucario-Mega-Z/
  );
  assert.equal(teamEligibilityError(withFirst('M-C', 'Lucario-Mega-Z')), null);
});

test('official forms and explicit battle-only aliases map to their roster rows', () => {
  const accepted = [
    'Raichu-Alola',
    'Tauros-Paldea-Combat',
    'Meowstic',
    'Meowstic-F',
    'Basculegion',
    'Basculegion-F',
    'Gourgeist',
    'Gourgeist-Small',
    'Gourgeist-Large',
    'Gourgeist-Super',
    'Lycanroc',
    'Lycanroc-Midnight',
    'Lycanroc-Dusk',
    'Aegislash-Blade',
    'Palafin-Hero',
    'Morpeko-Hangry',
    'Castform-Snowy',
    'Vivillon-Fancy',
    'Sinistcha-Masterpiece',
    'Polteageist-Antique',
  ];
  for (const pokemon of accepted)
    assert.equal(
      teamEligibilityError(withFirst('M-A', pokemon)),
      null,
      pokemon
    );

  for (const pokemon of [
    'Indeedee',
    'Indeedee-F',
    'Toxtricity',
    'Toxtricity-Low-Key',
  ]) {
    assert.equal(
      teamEligibilityError(withFirst('M-C', pokemon)),
      null,
      pokemon
    );
    assert.match(
      teamEligibilityError(withFirst('M-A', pokemon)),
      new RegExp(pokemon)
    );
  }

  assert.match(teamEligibilityError(withFirst('M-A', 'Floette')), /Floette/);
  assert.equal(teamEligibilityError(withFirst('M-A', 'Floette-Eternal')), null);
  assert.equal(
    teamEligibilityError(
      withFirst('M-A', {
        pokemon: 'Floette-Eternal',
        item: 'Floettite',
        ability: null,
      })
    ),
    null
  );
  assert.equal(teamEligibilityError(withFirst('M-A', 'Vivillon')), null);
  assert.match(
    teamEligibilityError(withFirst('M-A', 'Vivillon-Pokeball')),
    /Vivillon-Pokeball/
  );
});

test('generic and sex-specific Meowstic Mega identities resolve consistently', () => {
  assert.equal(battleSpecies('Meowstic-Mega')?.name, 'Meowstic-M-Mega');
  assert.equal(battleSpecies('Meowstic-M-Mega')?.name, 'Meowstic-M-Mega');
  assert.equal(battleSpecies('Meowstic-F-Mega')?.name, 'Meowstic-F-Mega');
  assert.equal(
    resolveBattleForm({ pokemon: 'Meowstic-Mega', item: null, ability: null })
      .pokemon,
    'Meowstic-M-Mega'
  );
  assert.equal(
    teamEligibilityError(
      withFirst('M-A', {
        pokemon: 'Meowstic',
        item: 'Meowsticite',
        ability: null,
      })
    ),
    null
  );
  assert.equal(
    teamEligibilityError(
      withFirst('M-A', {
        pokemon: 'Meowstic-F',
        item: 'Meowsticite',
        ability: null,
      })
    ),
    null
  );
});

test('Unknown retains its label and requires one complete supported roster', () => {
  const unknown = team('Unknown', [
    'Venusaur',
    'Charizard',
    'Blastoise',
    'Mawile',
    'Dragonite',
    'Mimikyu',
  ]);
  const before = structuredClone(unknown);
  assert.equal(teamEligibilityError(unknown), null);
  assert.equal(unknown.regulation, 'Unknown');
  assert.deepEqual(unknown, before);

  const ineligible = withFirst('Unknown', 'Brute Bonnet');
  assert.match(teamEligibilityError(ineligible), /Regulation Unknown/);
  assert.match(teamEligibilityError(ineligible), /Brute Bonnet/);

  assert.equal(teamEligibilityError(withFirst('Unknown', 'Maushold')), null);
  assert.equal(
    teamEligibilityError(withFirst('Unknown', 'Squawkabilly')),
    null
  );
  const mixed = team('Unknown', [
    'Maushold',
    'Squawkabilly',
    ...baseline.slice(2),
  ]);
  const mixedBefore = structuredClone(mixed);
  assert.match(teamEligibilityError(mixed), /no single supported roster/);
  assert.deepEqual(mixed, mixedBefore);
});

test('malformed, unsupported, and unknown identities fail without mutation', () => {
  assert.match(teamEligibilityError(team('M-A', baseline.slice(0, 5))), /six/);
  assert.match(teamEligibilityError(team('M-Z')), /M-Z/);
  assert.match(
    teamEligibilityError({ members: team('M-A').members }),
    /Regulation missing/
  );
  assert.match(
    teamEligibilityError({ ...team('M-A'), regulation: '' }),
    /Regulation missing/
  );
  assert.match(
    teamEligibilityError(team('M-A', [null, ...baseline.slice(1)])),
    /slot 1/
  );

  const unknown = withFirst('M-C', 'Missingno');
  const before = structuredClone(unknown);
  assert.match(teamEligibilityError(unknown), /Missingno/);
  assert.deepEqual(unknown, before);
});

test('M-D admits its new Pokémon and Megas, and earlier rosters do not', () => {
  const members = [
    { pokemon: 'Heatran', item: 'Heatranite', ability: null },
    'Tatsugiri-Stretchy',
    ...baseline.slice(2),
  ];
  assert.equal(teamEligibilityError(team('M-D', members)), null);
  assert.match(teamEligibilityError(team('M-C', members)), /not an eligible/);
  assert.equal(teamEligibilityError(team('Unknown', members)), null);
});

const vest = { pokemon: 'Venusaur', item: 'Assault Vest', ability: null };

test('items added in a later regulation are not permitted earlier', () => {
  assert.match(
    teamEligibilityError(withFirst('M-C', vest)),
    /Assault Vest is not a permitted held item/
  );
  assert.equal(teamEligibilityError(withFirst('M-D', vest)), null);
  assert.equal(teamEligibilityError(withFirst('Unknown', vest)), null);
});

test('teams move to the nearest regulation their contents match', () => {
  const settled = (input) => {
    settleRegulation('Fixture', input);
    return input;
  };
  const vested = {
    ...withFirst('M-C', vest),
    regulationInference: { method: 'post-date' },
  };
  assert.deepEqual(settled(structuredClone(vested)), withFirst('M-D', vest));
  assert.equal(settled(withFirst('M-C', 'Heatran')).regulation, 'M-D');
  for (const unchanged of [
    team('M-C'),
    team('Unknown'),
    withFirst('M-C', 'Brute Bonnet'),
  ])
    assert.deepEqual(settled(structuredClone(unchanged)), unchanged);

  const noteReason = () => {};
  assert.equal(rejectIneligibleTeam('Fixture', vested, noteReason), false);
  assert.equal(
    rejectIneligibleTeam(
      'Fixture',
      withFirst('M-C', 'Brute Bonnet'),
      noteReason
    ),
    true
  );
});

test('a moved team is admitted only while its new regulation is active', () => {
  const admit = (active) => {
    const reasons = [];
    const parsed = {
      teams: [{ ...withFirst('M-C', vest), id: 'vest', name: 'Vest' }],
      skipped: [],
    };
    const accepted = admitSourceTeams('Fixture', parsed, {
      fullHistory: false,
      activeRegulations: new Set(active),
      frozenIds: new Set(),
      noteReason: (reason) => reasons.push(reason),
      sourceStats: [],
    });
    return { accepted, reasons };
  };
  assert.deepEqual(admit(['M-C']), {
    accepted: [],
    reasons: ['outside_current_regulation'],
  });
  const { accepted } = admit(['M-C', 'M-D']);
  assert.deepEqual(
    accepted.map((one) => one.regulation),
    ['M-D']
  );
});

test('Mega stones resolve exact forms without rewriting saved pre-Mega abilities', () => {
  const member = {
    pokemon: 'Raichu',
    item: 'Raichunite Y',
    ability: 'Lightning Rod',
  };
  assert.deepEqual(resolveBattleForm(member), {
    pokemon: 'Raichu-Mega-Y',
    ability: 'No Guard',
    error: null,
  });
  assert.equal(member.ability, 'Lightning Rod');
  assert.equal(
    resolveBattleForm({ ...member, item: 'Raichunite X' }).pokemon,
    'Raichu-Mega-X'
  );
  assert.match(
    resolveBattleForm({ ...member, pokemon: 'Raichu-Mega-X' }).error,
    /conflict/i
  );
});

test('Palafin preserves its saved form by default', () => {
  const saved = {
    pokemon: 'Palafin',
    item: 'Leftovers',
    ability: 'Zero to Hero',
  };
  assert.equal(resolveBattleForm(saved).pokemon, 'Palafin');
  assert.equal(saved.pokemon, 'Palafin');
});

test('M-D Megas resolve with Showdown abilities and unreleased species stay unknown', () => {
  assert.deepEqual(
    resolveBattleForm({
      pokemon: 'Tatsugiri-Droopy',
      item: 'Tatsugirinite',
      ability: 'Commander',
    }),
    { pokemon: 'Tatsugiri-Droopy-Mega', ability: 'Special Order', error: null }
  );
  assert.equal(
    resolveBattleForm({
      pokemon: 'Heatran',
      item: 'Heatranite',
      ability: 'Flash Fire',
    }).ability,
    'Water Compaction'
  );
  assert.equal(battleSpecies('Koraidon'), undefined);
});

test('Champions stats use level 50 points and nature', () => {
  const points = { HP: 25, Atk: 32, Def: 1, SpA: 0, SpD: 1, Spe: 7 };
  const expected = {
    HP: 191,
    Atk: 204,
    Def: 116,
    SpA: 108,
    SpD: 121,
    Spe: 107,
  };
  for (const [stat, value] of Object.entries(points))
    assert.equal(
      championsStat('Dragonite', stat, value, 'Adamant'),
      expected[stat]
    );
  assert.equal(championsStat('Notamon', 'HP', 0, null), null);
});

test('move summaries show category and power, falling back to latest data', () => {
  assert.equal(moveSummary('Draco Meteor'), 'Special · 130');
  assert.equal(moveSummary('Protect'), 'Status');
  assert.equal(moveSummary('Mist Ball'), 'Special · 95');
  assert.equal(moveSummary('Low Kick'), 'Physical');
  assert.equal(moveSummary('Tailwind'), 'Status');
  assert.equal(moveSummary('Banana'), '');
});
