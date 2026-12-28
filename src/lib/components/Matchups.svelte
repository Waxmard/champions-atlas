<script lang="ts">
  import Brain from '@lucide/svelte/icons/brain';
  import Check from '@lucide/svelte/icons/check';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import CloudFog from '@lucide/svelte/icons/cloud-fog';
  import CloudRain from '@lucide/svelte/icons/cloud-rain';
  import Leaf from '@lucide/svelte/icons/leaf';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Search from '@lucide/svelte/icons/search';
  import Snowflake from '@lucide/svelte/icons/snowflake';
  import Sun from '@lucide/svelte/icons/sun';
  import Wind from '@lucide/svelte/icons/wind';
  import Zap from '@lucide/svelte/icons/zap';
  import { tick, untrack } from 'svelte';
  import ItemIcon from '#lib/components/ItemIcon.svelte';
  import MatchupCard from '#lib/components/MatchupCard.svelte';
  import MemberFilter from '#lib/components/MemberFilter.svelte';
  import MoveSlots from '#lib/components/MoveSlots.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SpreadNumbers from '#lib/components/SpreadNumbers.svelte';
  import SpreadStrip from '#lib/components/SpreadStrip.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import {
    battleSpeed,
    type BattleTerrain,
    type BattleWeather,
  } from '#lib/battle-calc.js';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import { normalize, type Member, type Team } from '#lib/catalog.js';
  import {
    buildsFor,
    catalogState,
    usageFor,
  } from '#lib/catalog-runtime.svelte.js';
  import {
    inForce,
    matchupCells,
    matchupRows,
    setMatchups,
    speedLabel,
    threatSets,
    type MatchupRow,
  } from '#lib/matchups.js';
  import { createOpponent, replaceMove } from '#lib/opponent.svelte.js';
  import { CHAMPIONS_STATS } from '#lib/paste.js';
  import { pokemonId } from '#lib/pokemon-names.js';
  import { later } from '#lib/timers.js';
  import { catalogSuggestions } from '#lib/workbench.js';

  let {
    members,
    teams,
    currentRegulation,
  }: {
    members: Member[];
    teams: Team[];
    currentRegulation: string;
  } = $props();
  let focus = $state<number | null>(null),
    search = $state(''),
    visible = $state(20),
    picker = $state<'spread' | 'build' | 'opposing' | 'your' | null>(null),
    slot = $state(0),
    ownMoves = $state<Record<number, string[]>>({}),
    threats = $state.raw<Member[] | null>(null),
    root = $state<HTMLElement>();

  const mine = $derived(
    members.map((member, index) =>
      ownMoves[index] ? { ...member, moves: ownMoves[index] } : member
    )
  );
  const opponent = createOpponent(() => ({
    members: mine,
    teams,
    regulation: currentRegulation,
  }));
  untrack(() => opponent.restore());
  const own = $derived(focus === null ? null : mine[focus]);
  const shown = $derived(own ? [own] : mine);
  const format = $derived(catalogState.format);
  const conditions = $derived(opponent.conditions);
  const hasConditions = $derived(
    opponent.options.trickRoom ||
      opponent.options.weathers.length > 0 ||
      opponent.options.terrains.length > 0
  );
  const rows = $derived(
    opponent.member
      ? matchupRows(shown, opponent.member, format, conditions)
      : []
  );
  const filtered = $derived(
    opponent.names.filter((pokemon) =>
      normalize(pokemon).includes(normalize(search))
    )
  );
  const listing = $derived(!opponent.name && !!own && !search.trim());
  $effect(() => {
    if (!listing) return;
    const all = teams;
    const regulation = currentRegulation;
    return later(
      () =>
        (threats = threatSets(
          all,
          regulation,
          (name) => buildsFor(regulation, name)[0]
        )),
      0
    );
  });
  const cards = $derived(
    listing && own && threats ? setMatchups(own, threats, format) : []
  );
  const ownOptions = $derived.by(() => {
    if (!own) return [];
    const held = new Set(own.moves.map(normalize));
    return catalogSuggestions(
      own,
      teams,
      currentRegulation,
      [],
      undefined,
      undefined,
      [],
      usageFor(currentRegulation, own.pokemon)
    )
      .moves.map(({ value }) => value)
      .filter((value) => !held.has(normalize(value)));
  });
  const icons: Record<BattleWeather | BattleTerrain, typeof Sun> = {
    Sun,
    Rain: CloudRain,
    Sand: Wind,
    Snow: Snowflake,
    Grassy: Leaf,
    Electric: Zap,
    Psychic: Brain,
    Misty: CloudFog,
  };

  const setLine = (member: Member, speed?: number, note = '') =>
    [
      member.nature ?? 'Neutral nature',
      speed === undefined ? '' : `${speed} Speed`,
      resolveBattleForm(member).ability ?? 'No ability',
      member.item ?? 'No item',
      note,
    ]
      .filter(Boolean)
      .join(' · ');
  const flip = (next: typeof picker) =>
    (picker = picker === next ? null : next);

  async function toStart() {
    await tick();
    root?.closest('.overflow-y-auto')?.scrollTo(0, 0);
  }
  function choose(pokemon: string) {
    opponent.choose(pokemon);
    search = '';
    visible = 20;
    picker = null;
    void toStart();
  }
  function show(index: number | null) {
    focus = index;
    picker = null;
  }
  function open(index: number) {
    show(index);
    void toStart();
  }
  function setSlot(side: 'opposing' | 'your', next: number | null) {
    picker = next === null ? null : side;
    slot = next ?? 0;
  }
  function chooseOwnMove(index: number, move: string) {
    if (focus === null || !own) return;
    ownMoves[focus] = replaceMove(own.moves, index, move);
    picker = null;
  }
  const takesCells = (row: MatchupRow, moves: string[]) =>
    moves.map((move) => {
      const takes = row.taken.find((hit) => hit.move === move);
      return takes && matchupCells({ ...row, takes })[0];
    });
  const dealsCells = (row: MatchupRow) =>
    row.member.moves.map((move) => {
      const deals = row.dealt.find((hit) => hit.move === move);
      return deals && matchupCells({ ...row, deals })[1];
    });
</script>

{#snippet toggle(
  label: string,
  on: boolean,
  onclick: () => void,
  offIcon: typeof Sun
)}
  {@const Icon = on ? Check : offIcon}
  <button
    type="button"
    class="tap hit-area inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-detail font-semibold aria-pressed:bg-primary aria-pressed:text-primary-content"
    aria-pressed={on}
    {onclick}
  >
    <Icon class="size-4" aria-hidden="true" />
    {label}
  </button>
{/snippet}

{#snippet conditionToggles(member: Member)}
  <div role="group" aria-label="Battle conditions" class="flex flex-wrap gap-2">
    {#if opponent.options.trickRoom}
      {@render toggle(
        'Trick Room',
        conditions.trickRoom,
        opponent.toggleTrickRoom,
        RotateCcw
      )}
    {/if}
    {#each opponent.options.weathers as weather (weather)}
      {@render toggle(
        weather,
        inForce('weather', weather, shown, member, conditions),
        () => opponent.toggleField('weather', weather, shown),
        icons[weather]
      )}
    {/each}
    {#each opponent.options.terrains as terrain (terrain)}
      {@render toggle(
        `${terrain} Terrain`,
        inForce('terrain', terrain, shown, member, conditions),
        () => opponent.toggleField('terrain', terrain, shown),
        icons[terrain]
      )}
    {/each}
  </div>
{/snippet}

{#snippet opposingMoves(member: Member, row?: MatchupRow)}
  <MoveSlots
    side="opposing"
    moves={member.moves}
    cells={row && takesCells(row, member.moves)}
    options={opponent.moveOptions}
    openSlot={picker === 'opposing' ? slot : null}
    onslot={(next) => setSlot('opposing', next)}
    onchoose={(index, move) => {
      opponent.useMove(index, move);
      picker = null;
    }}
  />
{/snippet}

<div bind:this={root} class="tap-rows min-w-0 space-y-3">
  <MemberFilter {members} {focus} onchange={show} />
  {#if !opponent.name}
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
    {#if own && listing}
      {@const speed = battleSpeed(own)}
      <p class="provenance max-w-[68ch]">
        {own.pokemon}{speed === undefined ? '' : ` (${speed} Speed)`} against the
        most used Pokémon, each on its most common set.
      </p>
      {#if resolveBattleForm(own).error}
        <p class="provenance">Can't calculate this set.</p>
      {:else if !threats}
        <p class="provenance">Calculating…</p>
      {:else}
        <ul aria-label="Matchups" class="min-w-0 space-y-4">
          {#each cards as { pokemon, row } (pokemon)}
            <MatchupCard
              {pokemon}
              {row}
              speed={row.opposing}
              onopen={() => choose(pokemon)}
            />
          {/each}
        </ul>
      {/if}
    {:else}
      {#if !own}
        <p class="provenance max-w-[68ch]">
          Pick an opposing Pokémon to see how each of your Pokémon fares against
          its most common set.
        </p>
      {/if}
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
            secondary={opponent.recentIds.includes(pokemonId(pokemon))
              ? 'Recent'
              : ''}
            glyph={{ kind: 'pokemon', value: pokemon }}
            onclick={() => choose(pokemon)}
          />
        {/each}
      </SuggestionList>
    {/if}
  {:else}
    {@const pokemon = opponent.member
      ? resolveBattleForm(opponent.member).pokemon
      : opponent.name}
    <button
      type="button"
      class="tap flex min-h-11 w-full items-center gap-2 px-2 text-start font-bold"
      aria-label="Change opposing Pokémon: {pokemon}"
      onclick={() => {
        opponent.clear();
        picker = null;
        void toStart();
      }}
    >
      <PokemonSprite {pokemon} />
      <span class="min-w-0 flex-1 wrap-anywhere">{pokemon}</span>
      <ChevronDown class="size-4 shrink-0 text-muted" aria-hidden="true" />
    </button>
    {#if !opponent.member}
      <p class="provenance">No set on record.</p>
    {/if}
  {/if}
  {#if opponent.member}
    {@const member = opponent.member}
    {#if opponent.items.length > 1}
      <div
        role="group"
        aria-label="Opposing item"
        class="grid grid-cols-6 gap-1"
      >
        {#each opponent.items as item (item)}
          {@const on = normalize(item) === normalize(member.item ?? '')}
          <button
            type="button"
            class="tap grid min-h-11 min-w-0 place-items-center"
            aria-label="Use {item} set"
            aria-pressed={on}
            title={item}
            onclick={() => {
              opponent.useItem(item);
              picker = null;
            }}
          >
            <ItemIcon {item} size={24} />
          </button>
        {/each}
      </div>
    {/if}
    <div class="space-y-1">
      {#if opponent.spreads.length > 1}
        <button
          type="button"
          class="tap flex min-h-11 w-full items-center gap-2 px-2 py-1.5 text-start"
          aria-label="Change opposing EV spread"
          aria-expanded={picker === 'spread'}
          onclick={() => flip('spread')}
        >
          <span class="min-w-0 flex-1">
            <SpreadStrip spread={member.spread} nature={member.nature} />
          </span>
          <ChevronDown
            class="size-4 shrink-0 transition-transform {picker === 'spread'
              ? 'rotate-180'
              : ''}"
            aria-hidden="true"
          />
        </button>
      {:else}
        <div class="px-2">
          <SpreadStrip spread={member.spread} nature={member.nature} />
        </div>
      {/if}
      {#if picker === 'spread'}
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
            count={opponent.spreads.length}
          >
            {#each opponent.spreads as option, index (index)}
              <SuggestionRow
                label={'Use ' +
                  (option.nature ?? 'neutral') +
                  ' spread ' +
                  (option.spread ?? 'no EVs')}
                selected={index === opponent.spreadIndex}
                onclick={() => {
                  opponent.useSpread(index);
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
      {/if}
      <p class="provenance">
        {setLine(
          member,
          own ? rows[0]?.opposing : battleSpeed(member, conditions),
          opponent.note
        )}
      </p>
      {#if opponent.builds.length > 1}
        <button
          type="button"
          class="tap flex min-h-11 w-full items-center gap-1 px-3 py-1 text-start"
          aria-label="Change opposing build"
          aria-expanded={picker === 'build'}
          onclick={() => flip('build')}
        >
          <span class="provenance min-w-0 flex-1">Common builds</span>
          <ChevronDown
            class="size-4 shrink-0 transition-transform {picker === 'build'
              ? 'rotate-180'
              : ''}"
            aria-hidden="true"
          />
        </button>
        {#if picker === 'build'}
          <SuggestionList
            id="matchup-build"
            label="Opposing build suggestions"
            count={opponent.builds.length}
          >
            {#each opponent.builds as option, index (index)}
              <SuggestionRow
                label={'Use build ' + (index + 1)}
                selected={index === opponent.buildIndex}
                onclick={() => {
                  opponent.useBuild(index);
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
        {/if}
      {/if}
    </div>
    {#if hasConditions}
      {@render conditionToggles(member)}
    {/if}
    {#if own}
      {@const row = rows[0]}
      {@const ownForm = resolveBattleForm(own)}
      <div class="min-w-0 space-y-1 px-2">
        <div class="flex items-center gap-2">
          <PokemonSprite pokemon={ownForm.pokemon} />
          <p class="term min-w-0 flex-1 wrap-anywhere">{ownForm.pokemon}</p>
          {#if row.order !== null}
            <span class="provenance shrink-0">
              {speedLabel(row, conditions.trickRoom)} · {row.speed}
            </span>
          {/if}
        </div>
        <SpreadStrip spread={own.spread} nature={own.nature} />
        <p class="provenance">{setLine(own)}</p>
        {#if !own.spread}
          <p class="provenance">No EVs set</p>
        {/if}
      </div>
      {#if ownForm.error}
        <p class="provenance">Can't calculate this set.</p>
      {:else}
        <section class="space-y-1">
          <h3 class="term">Takes</h3>
          {@render opposingMoves(member, row)}
        </section>
        <section class="space-y-1">
          <h3 class="term">Deals</h3>
          <MoveSlots
            side="your"
            moves={own.moves}
            cells={dealsCells(row)}
            options={ownOptions}
            openSlot={picker === 'your' ? slot : null}
            onslot={(next) => setSlot('your', next)}
            onchoose={chooseOwnMove}
          />
          {#if focus !== null && ownMoves[focus]}
            {@const index = focus}
            <div class="flex items-center gap-2">
              <p class="provenance min-w-0 flex-1">
                Trying other moves. Your team keeps its own.
              </p>
              <button
                type="button"
                class="tap min-h-11 shrink-0 px-3 text-sm font-semibold"
                onclick={() => {
                  delete ownMoves[index];
                  picker = null;
                }}
              >
                Reset moves
              </button>
            </div>
          {/if}
        </section>
      {/if}
    {:else}
      {@render opposingMoves(member)}
      <ul aria-label="Matchups" class="min-w-0 space-y-4">
        {#each rows as row, index (`${opponent.name}-${index}`)}
          <MatchupCard
            pokemon={row.member.pokemon}
            {row}
            speed={row.speed}
            trickRoom={conditions.trickRoom}
            note={ownMoves[index] ? 'Trying other moves' : ''}
            onopen={() => open(index)}
          />
        {/each}
      </ul>
    {/if}
  {/if}
</div>
