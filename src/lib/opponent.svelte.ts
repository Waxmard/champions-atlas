import { untrack } from 'svelte';
import type { BattleField } from '#lib/battle-calc.js';
import type { BattleFormat } from '#lib/battle-format.js';
import { normalize, type Member, type Team } from '#lib/catalog.js';
import {
  buildsFor,
  catalogState,
  ladderSpreadsFor,
  usageFor,
} from '#lib/catalog-runtime.svelte.js';
import {
  conditionOptions,
  likelySet,
  opposingItems,
  opposingNames,
  toggled,
  type FieldKind,
  type MatchupConditions,
} from '#lib/matchups.js';
import { pokemonId } from '#lib/pokemon-names.js';
import {
  recentFirst,
  recentOpponents,
  rememberOpponent,
} from '#lib/recent-opponents.js';
import { catalogSpreadSuggestions } from '#lib/spread-suggestions.js';
import { catalogSuggestions } from '#lib/workbench.js';

interface OpponentView {
  format: BattleFormat;
  name: string;
  item: string | null;
  build: number;
  moves: string[] | null;
  spreadIndex: number;
  conditions: MatchupConditions;
}

const blank = (format: BattleFormat, name = ''): OpponentView => ({
  format,
  name,
  item: null,
  build: 0,
  moves: null,
  spreadIndex: 0,
  conditions: { trickRoom: false, weather: null, terrain: null },
});

let view = $state(blank('doubles'));
let recents = $state<string[]>([]);

const setKey = ({
  item,
  ability,
  moves,
}: Pick<Member, 'item' | 'ability' | 'moves'>) =>
  [item ?? '', ability ?? '', ...moves].map(normalize).join();

export const replaceMove = (
  moves: readonly string[],
  slot: number,
  move: string
): string[] =>
  Array.from({ length: 4 }, (_, index) =>
    index === slot ? move : (moves[index] ?? '')
  ).filter(Boolean);

export function createOpponent(
  input: () => { members: Member[]; teams: Team[]; regulation: string }
) {
  untrack(() => {
    if (view.format !== catalogState.format) view = blank(catalogState.format);
    recents = recentOpponents(localStorage, catalogState.format);
  });
  const members = $derived(input().members);
  const teams = $derived(input().teams);
  const regulation = $derived(input().regulation);
  const names = $derived(
    recentFirst(opposingNames(teams, regulation, ladderSpreadsFor()), recents)
  );
  const recentIds = $derived(recents.map(pokemonId));
  const allBuilds = $derived(view.name ? buildsFor(regulation, view.name) : []);
  const standard = $derived(
    view.name
      ? likelySet(
          view.name,
          teams,
          regulation,
          allBuilds[0],
          ladderSpreadsFor()
        )
      : null
  );
  const item = $derived(view.item ?? standard?.member.item ?? null);
  const items = $derived(
    standard
      ? opposingItems(
          view.name,
          teams,
          regulation,
          standard.member.item,
          allBuilds,
          ladderSpreadsFor()
        )
      : []
  );
  const builds = $derived(
    allBuilds.filter((build) => normalize(build.item) === normalize(item ?? ''))
  );
  const likely = $derived(
    view.item === null && view.build === 0
      ? standard
      : likelySet(
          view.name,
          teams,
          regulation,
          builds[view.build],
          ladderSpreadsFor(),
          item ?? undefined
        )
  );
  const base = $derived(likely?.member ?? null);
  const spreads = $derived.by(() => {
    if (!base) return [];
    const others = catalogSpreadSuggestions(
      base,
      teams,
      regulation,
      5,
      [],
      ladderSpreadsFor()
    ).filter(
      ({ spread, nature }) => spread !== base.spread || nature !== base.nature
    );
    return [{ nature: base.nature, spread: base.spread }, ...others];
  });
  const member = $derived.by((): Member | null => {
    if (!base) return null;
    const { nature, spread } = spreads[view.spreadIndex] ?? base;
    return { ...base, moves: view.moves ?? base.moves, nature, spread };
  });
  const moveOptions = $derived.by(() => {
    if (!base) return [];
    const held = member?.moves.map(normalize) ?? [];
    return catalogSuggestions(
      base,
      teams,
      regulation,
      [],
      undefined,
      undefined,
      [],
      usageFor(regulation, base.pokemon)
    )
      .moves.map(({ value }) => value)
      .filter((value) => !held.includes(normalize(value)));
  });
  const options = $derived(
    member
      ? conditionOptions(members, member)
      : { trickRoom: false, weathers: [], terrains: [] }
  );
  const conditions = $derived.by((): MatchupConditions => {
    const { trickRoom, weather, terrain } = view.conditions;
    const kept = <T extends string>(
      value: T | 'None' | null | undefined,
      offered: readonly T[]
    ) =>
      value && (value === 'None' || offered.includes(value)) ? value : null;
    return {
      trickRoom: options.trickRoom && trickRoom,
      weather: kept(weather, options.weathers),
      terrain: kept(terrain, options.terrains),
    };
  });
  const note = $derived.by(() => {
    if (!base) return '';
    const build = view.moves ? undefined : builds[view.build];
    return [
      view.spreadIndex === 0 ? likely?.spreadNote : '',
      build && setKey(build) === setKey(base)
        ? `${Math.round(build.share * 100)}% of Pikalytics team sheets`
        : '',
      likely?.fromLadder && !view.moves ? 'Showdown ladder set' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });

  return {
    get name() {
      return view.name;
    },
    get names() {
      return names;
    },
    get recentIds() {
      return recentIds;
    },
    get member() {
      return member;
    },
    get items() {
      return items;
    },
    get builds() {
      return builds;
    },
    get buildIndex() {
      return view.build;
    },
    get spreads() {
      return spreads;
    },
    get spreadIndex() {
      return view.spreadIndex;
    },
    get moveOptions() {
      return moveOptions;
    },
    get options() {
      return options;
    },
    get conditions() {
      return conditions;
    },
    get note() {
      return note;
    },
    choose(name: string) {
      const id = pokemonId(name);
      const listed = names.find((other) => pokemonId(other) === id) ?? name;
      view = blank(catalogState.format, listed);
      recents = rememberOpponent(localStorage, catalogState.format, listed);
    },
    clear() {
      view = blank(catalogState.format);
    },
    restore() {
      if (!view.name && recents[0])
        view = blank(catalogState.format, recents[0]);
    },
    useItem(next: string) {
      view = { ...view, item: next, build: 0, moves: null, spreadIndex: 0 };
    },
    useBuild(index: number) {
      view = { ...view, build: index, moves: null, spreadIndex: 0 };
    },
    useSpread(index: number) {
      view.spreadIndex = index;
    },
    useMove(slot: number, move: string) {
      view.moves = replaceMove(member?.moves ?? [], slot, move);
    },
    toggleTrickRoom() {
      view.conditions.trickRoom = !conditions.trickRoom;
    },
    toggleField<K extends FieldKind>(
      kind: K,
      value: NonNullable<BattleField[K]>,
      shown: readonly Member[]
    ) {
      if (!member) return;
      view.conditions = {
        ...view.conditions,
        [kind]: toggled(kind, value, shown, member, conditions),
      };
    },
  };
}
