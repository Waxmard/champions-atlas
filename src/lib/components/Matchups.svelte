<script lang="ts">
  import Brain from '@lucide/svelte/icons/brain';
  import Check from '@lucide/svelte/icons/check';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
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
  import MatchupCard from '#lib/components/MatchupCard.svelte';
  import MemberFilter from '#lib/components/MemberFilter.svelte';
  import MoveSlots from '#lib/components/MoveSlots.svelte';
  import OpponentEditor from '#lib/components/OpponentEditor.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SpreadStrip from '#lib/components/SpreadStrip.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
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
  const id = $props.id();
  let focus = $state<number | null>(null),
    search = $state(''),
    visible = $state(20),
    slot = $state<number | null>(null),
    editing = $state<{ slot: number | null } | null>(null),
    ownMoves = $state<Record<number, string[]>>({}),
    threats = $state.raw<Member[] | null>(null),
    root = $state<HTMLElement>();
  let scroll = 0;
  let opener: Element | null = null;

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

  const setLine = (parts: (string | false)[]) =>
    parts.filter(Boolean).join(' · ');

  const scroller = () => root?.closest('.overflow-y-auto');
  async function toStart() {
    await tick();
    scroller()?.scrollTo(0, 0);
  }
  function edit(index: number | null) {
    scroll = scroller()?.scrollTop ?? 0;
    opener = document.activeElement;
    editing = { slot: index };
  }
  async function back() {
    editing = null;
    await tick();
    scroller()?.scrollTo(0, scroll);
    if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  }
  function changePokemon() {
    opponent.clear();
    editing = null;
    slot = null;
    void toStart();
  }
  function choose(pokemon: string) {
    opponent.choose(pokemon);
    search = '';
    visible = 20;
    slot = null;
    void toStart();
  }
  function show(index: number | null) {
    focus = index;
    slot = null;
  }
  function open(index: number) {
    show(index);
    void toStart();
  }
  function chooseOwnMove(index: number, move: string) {
    if (focus === null || !own) return;
    ownMoves[focus] = replaceMove(own.moves, index, move);
    slot = null;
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
    class="tap hit-area inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-detail font-semibold text-muted aria-pressed:text-base-content"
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

{#snippet opponentRow(
  action: string,
  pokemon: string,
  line: string,
  onclick: () => void
)}
  <button
    type="button"
    class="tap flex min-h-11 w-full items-center gap-2 px-2 py-1 text-start"
    aria-label="{action} opposing Pokémon: {pokemon}"
    aria-describedby="{id}-opponent"
    {onclick}
  >
    <PokemonSprite {pokemon} />
    <span class="min-w-0 flex-1">
      <span class="block font-bold wrap-anywhere">{pokemon}</span>
      <span id="{id}-opponent" class="provenance block">{line}</span>
    </span>
    <ChevronRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
  </button>
{/snippet}

<div bind:this={root} class="min-w-0">
  {#if editing && opponent.member}
    <OpponentEditor
      {opponent}
      member={opponent.member}
      {teams}
      {currentRegulation}
      slot={editing.slot}
      onchangepokemon={changePokemon}
      onback={back}
    />
  {/if}
  <div hidden={!!editing} class="min-w-0 space-y-3">
    <MemberFilter {members} {focus} onchange={show} />
    {#if !opponent.name}
      <div class="field">
        <Search
          class="size-5 shrink-0 text-base-content/70"
          aria-hidden="true"
        />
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
          <ul
            aria-label="Matchups"
            class="min-w-0 divide-y divide-base-300 border-t border-base-300"
          >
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
            Pick an opposing Pokémon to see how each of your Pokémon fares
            against its most common set.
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
    {:else if !opponent.member}
      {@render opponentRow(
        'Change',
        opponent.name,
        'No set on record.',
        changePokemon
      )}
    {/if}
    {#if opponent.member}
      {@const member = opponent.member}
      {@const speed = own ? rows[0]?.opposing : battleSpeed(member, conditions)}
      {@render opponentRow(
        'Edit',
        resolveBattleForm(member).pokemon,
        setLine([
          member.nature ?? 'Neutral nature',
          speed !== undefined && `${speed} Speed`,
          member.item ?? 'No item',
          opponent.edited && 'Edited',
        ]),
        () => edit(null)
      )}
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
          <p class="provenance">
            {setLine([
              own.nature ?? 'Neutral nature',
              ownForm.ability ?? 'No ability',
              own.item ?? 'No item',
            ])}
          </p>
          {#if !own.spread}
            <p class="provenance">No EVs set</p>
          {/if}
        </div>
        {#if ownForm.error}
          <p class="provenance">Can't calculate this set.</p>
        {:else}
          <section class="space-y-1">
            <h3 class="term px-2">Takes</h3>
            <MoveSlots
              side="opposing"
              moves={member.moves}
              cells={takesCells(row, member.moves)}
              onslot={edit}
            />
          </section>
          <section class="space-y-1">
            <h3 class="term px-2">Deals</h3>
            <MoveSlots
              side="your"
              moves={own.moves}
              cells={dealsCells(row)}
              options={ownOptions}
              openSlot={slot}
              onslot={(next) => (slot = next)}
              onchoose={chooseOwnMove}
            />
            {#if focus !== null && ownMoves[focus]}
              {@const index = focus}
              <div class="flex items-center gap-2">
                <p class="provenance min-w-0 flex-1">
                  Trying other moves. Your team keeps its own.
                </p>
                <Button
                  class="min-h-11 shrink-0"
                  onclick={() => {
                    delete ownMoves[index];
                    slot = null;
                  }}
                >
                  Reset moves
                </Button>
              </div>
            {/if}
          </section>
        {/if}
      {:else}
        <ul
          aria-label="Matchups"
          class="min-w-0 divide-y divide-base-300 border-t border-base-300"
        >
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
</div>
