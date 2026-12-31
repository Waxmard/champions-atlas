import { untrack } from 'svelte';
import type { BattleField } from '#lib/battle-calc.js';
import type { BattleFormat } from '#lib/battle-format.js';
import { normalize, type Member, type Team } from '#lib/catalog.js';
import {
  buildsFor,
  catalogState,
  ladderSpreadsFor,
} from '#lib/catalog-runtime.svelte.js';
import {
  beforeMega,
  conditionOptions,
  isMega,
  likelySet,
  opposingBuilds,
  opposingItems,
  opposingNames,
  setKey,
  toggled,
  type FieldKind,
  type MatchupConditions,
} from '#lib/matchups.js';
import { withPreMegaAbility } from '#lib/movepools.js';
import { baseForm, pokemonId } from '#lib/pokemon-names.js';
import {
  recentFirst,
  recentOpponents,
  rememberOpponent,
} from '#lib/recent-opponents.js';

interface OpponentView {
  format: BattleFormat;
  name: string;
  item: string | null;
  build: number;
  edit: Member | null;
  evolved: boolean;
  conditions: MatchupConditions;
}

const blank = (format: BattleFormat, name = ''): OpponentView => ({
  format,
  name,
  item: null,
  build: 0,
  edit: null,
  evolved: true,
  conditions: {
    trickRoom: false,
    intimidate: true,
    weather: null,
    terrain: null,
  },
});

let view = $state(blank('doubles'));
let recents = $state<string[]>([]);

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
  const buildsWith = (held: string | null) =>
    held ? opposingBuilds(view.name, teams, regulation, held, allBuilds) : [];
  const builds = $derived(buildsWith(item));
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
  const member = $derived(view.edit ?? base);
  const mega = $derived(!!member && isMega(member));
  const battler = $derived(
    member && mega && !view.evolved ? beforeMega(member) : member
  );
  const heldItem = $derived(member?.item ?? null);
  const shownBuilds = $derived(buildsWith(heldItem));
  const buildIndex = $derived.by(() => {
    if (!member) return -1;
    const { pokemon } = member;
    const key = setKey(member);
    return shownBuilds.findIndex(
      (build) => setKey({ ...build, pokemon }) === key
    );
  });
  const options = $derived(
    battler
      ? conditionOptions(members, battler)
      : { trickRoom: false, intimidate: false, weathers: [], terrains: [] }
  );
  const conditions = $derived.by((): MatchupConditions => {
    const { trickRoom, intimidate, weather, terrain } = view.conditions;
    const kept = <T extends string>(
      value: T | 'None' | null | undefined,
      offered: readonly T[]
    ) =>
      value && (value === 'None' || offered.includes(value)) ? value : null;
    return {
      trickRoom: options.trickRoom && trickRoom,
      intimidate: options.intimidate && intimidate,
      weather: kept(weather, options.weathers),
      terrain: kept(terrain, options.terrains),
    };
  });
  const note = $derived(
    view.edit || !likely
      ? ''
      : [likely.spreadNote, likely.fromLadder ? 'Showdown ladder set' : '']
          .filter(Boolean)
          .join(' · ')
  );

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
    get battler() {
      return battler;
    },
    get mega() {
      return mega;
    },
    get evolved() {
      return view.evolved;
    },
    get items() {
      return items;
    },
    get builds() {
      return shownBuilds;
    },
    get buildIndex() {
      return buildIndex;
    },
    get edited() {
      return view.edit !== null;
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
    restore() {
      if (!view.name && recents[0])
        view = blank(catalogState.format, recents[0]);
    },
    useItem(next: string) {
      const opening =
        normalize(next) === normalize(standard?.member.item ?? '');
      view = { ...view, item: opening ? null : next, build: 0, edit: null };
    },
    useBuild(index: number) {
      view = { ...view, item: member?.item ?? null, build: index, edit: null };
    },
    edit(
      patch: Partial<
        Pick<
          Member,
          'pokemon' | 'item' | 'ability' | 'nature' | 'spread' | 'moves'
        >
      >
    ) {
      if (!member) return;
      const next = { ...member, ...patch };
      view = {
        ...view,
        edit:
          'item' in patch
            ? withPreMegaAbility({ ...next, pokemon: baseForm(next.pokemon) })
            : next,
      };
    },
    toggleMega() {
      view.evolved = !view.evolved;
    },
    toggleTrickRoom() {
      view.conditions.trickRoom = !conditions.trickRoom;
    },
    toggleIntimidate() {
      view.conditions.intimidate = !conditions.intimidate;
    },
    toggleField<K extends FieldKind>(
      kind: K,
      value: NonNullable<BattleField[K]>,
      shown: readonly Member[]
    ) {
      if (!battler) return;
      view.conditions = {
        ...view.conditions,
        [kind]: toggled(kind, value, shown, battler, conditions),
      };
    },
  };
}
