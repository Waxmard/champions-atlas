<script lang="ts" module>
  import type { BattleFormat } from '#lib/battle-format.js';
  import type { MatchupConditions } from '#lib/matchups.js';

  interface OpponentView {
    format: BattleFormat;
    name: string;
    item: string | null;
    moves: string[] | null;
    spreadIndex: number;
    buildIndex: number;
    conditions: MatchupConditions;
  }
  const blank = (format: BattleFormat, name: string): OpponentView => ({
    format,
    name,
    item: null,
    moves: null,
    spreadIndex: 0,
    buildIndex: 0,
    conditions: { trickRoom: false, weather: null },
  });
  let view = $state(blank('doubles', ''));
</script>

<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import CloudSun from '@lucide/svelte/icons/cloud-sun';
  import Search from '@lucide/svelte/icons/search';
  import { untrack } from 'svelte';
  import ItemIcon from '#lib/components/ItemIcon.svelte';
  import MatchupCard from '#lib/components/MatchupCard.svelte';
  import OpposingMoves from '#lib/components/OpposingMoves.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SpreadNumbers from '#lib/components/SpreadNumbers.svelte';
  import SpreadStrip from '#lib/components/SpreadStrip.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import {
    megaStoneTargets,
    normalize,
    type Member,
    type Team,
  } from '#lib/catalog.js';
  import {
    buildsFor,
    catalogState,
    ladderSpreadsFor,
    usageFor,
  } from '#lib/catalog-runtime.svelte.js';
  import {
    conditionOptions,
    likelySet,
    matchupRows,
    opposingNames,
  } from '#lib/matchups.js';
  import { CHAMPIONS_STATS } from '#lib/paste.js';
  import { pokemonId } from '#lib/pokemon-names.js';
  import {
    recentFirst,
    recentOpponents,
    rememberOpponent,
  } from '#lib/recent-opponents.js';
  import { catalogSpreadSuggestions } from '#lib/spread-suggestions.js';
  import { catalogSuggestions } from '#lib/workbench.js';

  let {
    members,
    teams,
    currentRegulation,
  }: { members: Member[]; teams: Team[]; currentRegulation: string } = $props();
  let recents = $state<string[]>(
      untrack(() => recentOpponents(localStorage, catalogState.format))
    ),
    search = $state(''),
    visible = $state(20),
    picker = $state<
      'item' | 'spread' | 'build' | 'moves' | 'conditions' | null
    >(null),
    slot = $state(0);
  untrack(() => {
    const newest = recents[0] ?? '';
    if (view.format !== catalogState.format || view.name !== newest)
      view = blank(catalogState.format, newest);
  });
  const names = $derived(
    recentFirst(
      opposingNames(teams, currentRegulation, ladderSpreadsFor()),
      recents
    )
  );
  const recentIds = $derived(new Set(recents.map(pokemonId)));
  const filtered = $derived(
    names.filter((pokemon) => normalize(pokemon).includes(normalize(search)))
  );
  const builds = $derived(
    view.name ? buildsFor(currentRegulation, view.name) : []
  );
  const likely = $derived(
    view.name
      ? likelySet(
          view.name,
          teams,
          currentRegulation,
          builds[view.buildIndex],
          ladderSpreadsFor()
        )
      : null
  );
  const base = $derived(likely?.member ?? null);
  const build = $derived.by(() => {
    const candidate = builds[view.buildIndex];
    if (!base || !candidate || view.item !== null || view.moves !== null)
      return undefined;
    const key = ({
      item,
      ability,
      moves,
    }: Pick<Member, 'item' | 'ability' | 'moves'>) =>
      [item ?? '', ability ?? '', ...moves].map(normalize).join();
    return key(candidate) === key(base) ? candidate : undefined;
  });
  const suggestions = $derived(
    base
      ? catalogSuggestions(
          base,
          teams,
          currentRegulation,
          [],
          undefined,
          undefined,
          [],
          usageFor(currentRegulation, base.pokemon)
        )
      : null
  );
  const itemOptions = $derived.by(() => {
    if (!base || !suggestions) return [];
    const others = suggestions.items
      .map(({ value }) => value)
      .filter((value) => value !== base.item)
      .slice(0, 5);
    return [base.item ?? '', ...others];
  });
  const spreadOptions = $derived.by(() => {
    if (!base) return [];
    const others = catalogSpreadSuggestions(
      base,
      teams,
      currentRegulation,
      5,
      [],
      ladderSpreadsFor()
    ).filter(
      ({ spread, nature }) => spread !== base.spread || nature !== base.nature
    );
    return [{ nature: base.nature, spread: base.spread }, ...others];
  });
  const opponent = $derived(
    base
      ? {
          ...base,
          item: view.item ?? base.item,
          moves: view.moves ?? base.moves,
          nature: spreadOptions[view.spreadIndex]?.nature ?? base.nature,
          spread: spreadOptions[view.spreadIndex]?.spread ?? base.spread,
        }
      : null
  );
  const moveOptions = $derived.by(() => {
    const held = new Set(opponent?.moves.map(normalize));
    return (suggestions?.moves ?? [])
      .map(({ value }) => value)
      .filter((value) => !held.has(normalize(value)));
  });
  const options = $derived(
    opponent ? conditionOptions(members, opponent) : null
  );
  const active = $derived.by((): MatchupConditions => {
    const { trickRoom, weather } = view.conditions;
    return {
      trickRoom: !!options?.trickRoom && trickRoom,
      weather: weather && options?.weathers.includes(weather) ? weather : null,
    };
  });
  const rows = $derived(
    opponent ? matchupRows(members, opponent, catalogState.format, active) : []
  );
  const pressed =
    'bg-primary text-primary-content hover:bg-primary hover:text-primary-content';

  function choose(pokemon: string) {
    view = blank(catalogState.format, pokemon);
    recents = rememberOpponent(localStorage, catalogState.format, pokemon);
    search = '';
    visible = 20;
    picker = null;
  }
  function chooseMove(index: number, move: string) {
    view.moves = Array.from({ length: 4 }, (_, at) =>
      at === index ? move : (opponent?.moves[at] ?? '')
    ).filter(Boolean);
    picker = null;
  }
</script>

{#snippet toggle(label: string, on: boolean, onclick: () => void)}
  <Button
    variant="quiet"
    class="min-h-11 {on ? pressed : ''}"
    aria-pressed={on}
    {onclick}
  >
    {label}
  </Button>
{/snippet}

<div class="min-w-0 space-y-3">
  {#if !view.name}
    <div class="field">
      <Search class="size-5 shrink-0 text-base-content/70" aria-hidden="true" />
      <input
        aria-label="Opposing Pokémon"
        placeholder="Find an opposing Pokémon…"
        bind:value={search}
        oninput={() => (visible = 20)}
        class="min-w-0 flex-1 bg-transparent text-base focus:outline-none"
      />
    </div>
    <p class="provenance max-w-[68ch]">
      Pick an opposing Pokémon to see how each of your Pokémon fares against its
      most common set.
    </p>
    <SuggestionList
      id="matchup-pokemon"
      label="Opposing Pokémon list"
      count={filtered.length}
      empty="No matching Pokémon."
      hasMore={filtered.length > visible}
      moreLabel="Show 20 more"
      onshowmore={() => (visible += 20)}
    >
      {#each filtered.slice(0, visible) as pokemon (pokemon)}
        <SuggestionRow
          label={'Pick ' + pokemon}
          primary={pokemon}
          secondary={recentIds.has(pokemonId(pokemon)) ? 'Recent' : ''}
          glyph={{ kind: 'pokemon', value: pokemon }}
          onclick={() => choose(pokemon)}
        />
      {/each}
    </SuggestionList>
  {:else if !base || !opponent}
    <div class="flex items-center gap-2">
      <p class="provenance">No set on record for {view.name}.</p>
      <Button
        variant="quiet"
        class="ms-auto min-h-11"
        onclick={() => (view.name = '')}
      >
        Change
      </Button>
    </div>
  {:else}
    {@const form = resolveBattleForm(opponent)}
    <div class="flex items-center gap-2">
      <PokemonSprite pokemon={form.pokemon} />
      <p class="term">{form.pokemon}</p>
      {#if opponent.item && megaStoneTargets(opponent.item)}
        <span
          class="ms-auto grid size-11 shrink-0 place-items-center"
          title={opponent.item}
        >
          <ItemIcon item={opponent.item} size={24} />
        </span>
      {:else}
        <button
          type="button"
          class="ms-auto grid size-11 shrink-0 place-items-center rounded-field hover:bg-base-200/70"
          aria-label="Change opposing item"
          aria-expanded={picker === 'item'}
          title={opponent.item ?? 'No item'}
          onclick={() => (picker = picker === 'item' ? null : 'item')}
        >
          <ItemIcon item={opponent.item ?? ''} size={24} />
        </button>
      {/if}
      {#if options && (options.trickRoom || options.weathers.length)}
        <Button
          size="icon-compact"
          class={active.trickRoom || active.weather ? pressed : ''}
          aria-label="Conditions"
          aria-expanded={picker === 'conditions'}
          onclick={() =>
            (picker = picker === 'conditions' ? null : 'conditions')}
        >
          <CloudSun class="size-5" aria-hidden="true" />
        </Button>
      {/if}
      <Button
        variant="quiet"
        class="min-h-11"
        onclick={() => {
          view.name = '';
          picker = null;
        }}
      >
        Change
      </Button>
    </div>
    <div class="space-y-1">
      <button
        type="button"
        class="w-full rounded-field px-1 py-1 text-start hover:bg-base-200/70"
        aria-label="Change opposing EV spread"
        aria-expanded={picker === 'spread'}
        onclick={() => (picker = picker === 'spread' ? null : 'spread')}
      >
        <SpreadStrip spread={opponent.spread} nature={opponent.nature} />
      </button>
      <p class="provenance">
        {opponent.nature ?? 'Neutral nature'}{rows[0]?.opposing === undefined
          ? ''
          : ` · ${rows[0].opposing} Speed`} · {form.ability ?? 'No ability'} · {opponent.item ??
          'No item'}{likely?.spreadNote && view.spreadIndex === 0
          ? ` · ${likely.spreadNote}`
          : ''}{build
          ? ` · ${Math.round(build.share * 100)}% of Pikalytics team sheets`
          : ''}{likely?.fromLadder && view.item === null && view.moves === null
          ? ' · Showdown ladder set'
          : ''}
      </p>
      <OpposingMoves
        moves={opponent.moves}
        options={moveOptions}
        slot={picker === 'moves' ? slot : null}
        onslot={(next) => {
          picker = next === null ? null : 'moves';
          slot = next ?? 0;
        }}
        onchoose={chooseMove}
      />
      {#if builds.length > 1}
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-1 rounded-field px-1 py-1 text-start hover:bg-base-200/70"
          aria-label="Change opposing build"
          aria-expanded={picker === 'build'}
          onclick={() => (picker = picker === 'build' ? null : 'build')}
        >
          <span class="provenance min-w-0 flex-1">Common builds</span>
          <ChevronDown
            class="size-4 shrink-0 transition-transform {picker === 'build'
              ? 'rotate-180'
              : ''}"
            aria-hidden="true"
          />
        </button>
      {/if}
    </div>
    {#if picker === 'item'}
      <SuggestionList
        id="matchup-item"
        label="Opposing item suggestions"
        count={itemOptions.length}
      >
        {#each itemOptions as option (option)}
          <SuggestionRow
            label={'Use ' + (option || 'no') + ' item'}
            primary={option || 'No item'}
            glyph={{ kind: 'item', value: option }}
            selected={option === (view.item ?? base.item ?? '')}
            onclick={() => {
              view.item = option || null;
              picker = null;
            }}
          />
        {/each}
      </SuggestionList>
    {:else if picker === 'spread'}
      <div>
        <div
          class="mt-1 grid grid-cols-6 px-3 text-center text-tiny font-bold"
          aria-hidden="true"
        >
          {#each CHAMPIONS_STATS as stat (stat)}
            <span class="text-muted">{stat}</span>
          {/each}
        </div>
        <SuggestionList
          id="matchup-spread"
          label="Opposing EV spread suggestions"
          count={spreadOptions.length}
        >
          {#each spreadOptions as option, index (index)}
            <SuggestionRow
              label={'Use ' +
                (option.nature ?? 'neutral') +
                ' spread ' +
                (option.spread ?? 'no EVs')}
              selected={index === view.spreadIndex}
              onclick={() => {
                view.spreadIndex = index;
                picker = null;
              }}
            >
              <span class="min-w-0 flex-1 py-1.5">
                <SpreadNumbers
                  spread={option.spread ?? ''}
                  nature={option.nature}
                />
                <span class="provenance mt-0.5 block">
                  {option.nature ?? 'Neutral nature'}
                </span>
              </span>
            </SuggestionRow>
          {/each}
        </SuggestionList>
      </div>
    {:else if picker === 'build'}
      <SuggestionList
        id="matchup-build"
        label="Opposing build suggestions"
        count={builds.length}
      >
        {#each builds as option, index (index)}
          <SuggestionRow
            label={'Use build ' + (index + 1)}
            selected={index === view.buildIndex}
            onclick={() => {
              view.buildIndex = index;
              view.item = null;
              view.moves = null;
              view.spreadIndex = 0;
              picker = null;
            }}
          >
            <span class="min-w-0 flex-1 py-1.5">
              {option.item} · {option.ability} · {Math.round(
                option.share * 100
              )}%
              <span class="provenance mt-0.5 block">
                {option.moves.join(' · ')}
              </span>
            </span>
          </SuggestionRow>
        {/each}
      </SuggestionList>
    {:else if picker === 'conditions' && options}
      <div role="group" aria-label="Battle conditions" class="space-y-1">
        <div class="flex flex-wrap gap-2">
          {#if options.trickRoom}
            {@render toggle(
              'Trick Room',
              active.trickRoom,
              () => (view.conditions.trickRoom = !active.trickRoom)
            )}
          {/if}
          {#each options.weathers as weather (weather)}
            {@render toggle(
              weather,
              active.weather === weather,
              () =>
                (view.conditions.weather =
                  active.weather === weather ? null : weather)
            )}
          {/each}
        </div>
        {#if options.weathers.length}
          <p class="provenance">Turn on a weather to apply it to every card.</p>
        {/if}
      </div>
    {/if}
    <ul aria-label="Matchups" class="min-w-0 space-y-2">
      {#each rows as row, index (`${view.name}-${index}`)}
        <MatchupCard
          pokemon={row.member.pokemon}
          {row}
          speed={row.speed}
          trickRoom={active.trickRoom}
        />
      {/each}
    </ul>
  {/if}
</div>
