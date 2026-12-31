<script lang="ts">
  import Brain from '@lucide/svelte/icons/brain';
  import Check from '@lucide/svelte/icons/check';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import CloudFog from '@lucide/svelte/icons/cloud-fog';
  import CloudRain from '@lucide/svelte/icons/cloud-rain';
  import Dna from '@lucide/svelte/icons/dna';
  import Leaf from '@lucide/svelte/icons/leaf';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Snowflake from '@lucide/svelte/icons/snowflake';
  import Sun from '@lucide/svelte/icons/sun';
  import TrendingDown from '@lucide/svelte/icons/trending-down';
  import Wind from '@lucide/svelte/icons/wind';
  import Zap from '@lucide/svelte/icons/zap';
  import { tick, untrack } from 'svelte';
  import MatchupCard from '#lib/components/MatchupCard.svelte';
  import MoveSlots from '#lib/components/MoveSlots.svelte';
  import OpponentEditor from '#lib/components/OpponentEditor.svelte';
  import OpponentList from '#lib/components/OpponentList.svelte';
  import OpponentPicker from '#lib/components/OpponentPicker.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SpreadStrip from '#lib/components/SpreadStrip.svelte';
  import TeamToolModal from '#lib/components/TeamToolModal.svelte';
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
    beforeMega,
    inForce,
    isMega,
    matchupCells,
    matchupRows,
    setMatchups,
    speedLabel,
    threatSets,
    type MatchupRow,
  } from '#lib/matchups.js';
  import { createOpponent, replaceMove } from '#lib/opponent.svelte.js';
  import { baseForm, pokemonId } from '#lib/pokemon-names.js';
  import { later } from '#lib/timers.js';
  import { catalogSuggestions } from '#lib/workbench.js';

  let {
    members,
    teams,
    currentRegulation,
    error = '',
    onclose,
  }: {
    members: Member[];
    teams: Team[];
    currentRegulation: string;
    error?: string;
    onclose: () => void;
  } = $props();
  const id = $props.id();
  let focus = $state<number | null>(null),
    comparing = $state(false),
    slot = $state<number | null>(null),
    editing = $state<{ slot: number | null } | null>(null),
    ownMoves = $state<Record<number, string[]>>({}),
    unevolved = $state<Record<number, boolean>>({}),
    threats = $state.raw<Member[] | null>(null),
    root = $state<HTMLElement>();
  let scroll = 0;
  let teamScroll = 0;
  let opener: Element | null = null;

  const mine = $derived(
    members.map((member, index) =>
      ownMoves[index] ? { ...member, moves: ownMoves[index] } : member
    )
  );
  const battlers = $derived(
    mine.map((member, index) =>
      unevolved[index] && isMega(member) ? beforeMega(member) : member
    )
  );
  const megas = $derived(
    mine.flatMap((member, index) =>
      (focus === null || focus === index) && isMega(member) ? [index] : []
    )
  );
  const opponent = createOpponent(() => ({
    members: battlers,
    teams,
    regulation: currentRegulation,
  }));
  untrack(() => opponent.restore());
  const editor = $derived(opponent.member ? editing : null);
  const own = $derived(focus === null ? null : battlers[focus]);
  const shown = $derived(own ? [own] : battlers);
  const format = $derived(catalogState.format);
  const conditions = $derived(opponent.conditions);
  const hasConditions = $derived(
    opponent.mega ||
      megas.length > 0 ||
      opponent.options.trickRoom ||
      opponent.options.intimidate ||
      opponent.options.weathers.length > 0 ||
      opponent.options.terrains.length > 0
  );
  const rows = $derived(
    opponent.battler
      ? matchupRows(shown, opponent.battler, format, conditions)
      : []
  );
  const listing = $derived(!!own && (comparing || !opponent.name));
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
    if (focus === null) return [];
    const member = mine[focus];
    const held = new Set(member.moves.map(normalize));
    return catalogSuggestions(
      member,
      teams,
      currentRegulation,
      [],
      undefined,
      undefined,
      [],
      usageFor(currentRegulation, member.pokemon)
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
  async function scrollTo(top: number) {
    await tick();
    scroller()?.scrollTo(0, top);
  }
  function edit(index: number | null) {
    scroll = scroller()?.scrollTop ?? 0;
    opener = document.activeElement;
    editing = { slot: index };
  }
  async function back() {
    editing = null;
    await scrollTo(scroll);
    if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  }
  function choose(pokemon: string) {
    const stay = !!editor;
    teamScroll = 0;
    opponent.choose(pokemon);
    comparing = false;
    slot = null;
    if (stay && opponent.member) {
      editing = { slot: null };
      scroll = 0;
      return;
    }
    editing = null;
    void scrollTo(0);
  }
  function pick(pokemon: string) {
    if (pokemonId(pokemon) !== pokemonId(opponent.name)) choose(pokemon);
  }
  function compare() {
    comparing = true;
    editing = null;
    slot = null;
    void scrollTo(0);
  }
  function endCompare() {
    comparing = false;
    void scrollTo(0);
  }
  function show(index: number | null) {
    const viewChanges = (index === null) !== (focus === null);
    if (viewChanges && index !== null) teamScroll = scroller()?.scrollTop ?? 0;
    focus = index;
    slot = null;
    if (index === null) comparing = false;
    if (viewChanges) void scrollTo(index === null ? teamScroll : 0);
  }
  const onback = $derived(
    editor ? back : comparing ? endCompare : own ? () => show(null) : undefined
  );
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
  offIcon: typeof Sun,
  pokemon = '',
  name?: string
)}
  {const Icon = $derived(on ? Check : offIcon)}
  <button
    type="button"
    class="tap hit-area inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-detail font-semibold text-muted aria-pressed:text-base-content"
    aria-pressed={on}
    aria-label={name}
    {onclick}
  >
    <Icon class="size-4" aria-hidden="true" />
    {#if pokemon}
      <PokemonSprite {pokemon} size={20} />
    {/if}
    {label}
  </button>
{/snippet}

{#snippet megaToggle(
  set: Member,
  side: 'opposing' | 'your',
  on: boolean,
  onclick: () => void
)}
  {@render toggle(
    'Mega',
    on,
    onclick,
    Dna,
    resolveBattleForm(set).pokemon,
    `Mega Evolve ${side} ${baseForm(set.pokemon)}`
  )}
{/snippet}

{#snippet ownMegas()}
  {#each megas as index (index)}
    {@render megaToggle(
      mine[index],
      'your',
      !unevolved[index],
      () => (unevolved[index] = !unevolved[index])
    )}
  {/each}
{/snippet}

{#snippet conditionToggles(member: Member)}
  <div role="group" aria-label="Battle conditions" class="flex flex-wrap gap-2">
    {#if opponent.mega && opponent.member}
      {@render megaToggle(
        opponent.member,
        'opposing',
        opponent.evolved,
        opponent.toggleMega
      )}
    {/if}
    {@render ownMegas()}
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
    {#if opponent.options.intimidate}
      {@render toggle(
        'Intimidate',
        conditions.intimidate ?? false,
        opponent.toggleIntimidate,
        TrendingDown
      )}
    {/if}
  </div>
{/snippet}

{#snippet mostUsed()}
  {#if own}
    {const speed = $derived(battleSpeed(own))}
    {#if megas.length}
      <div
        role="group"
        aria-label="Battle conditions"
        class="flex flex-wrap gap-2"
      >
        {@render ownMegas()}
      </div>
    {/if}
    <p class="provenance max-w-[68ch]">
      {own.pokemon}{speed === undefined ? '' : ` (${speed} Speed)`} against the most
      used Pokémon, each on its most common set.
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
            onopen={() => {
              pick(pokemon);
              endCompare();
            }}
          />
        {/each}
      </ul>
    {/if}
  {/if}
{/snippet}

{#snippet opponentRow(member: Member | null)}
  {const pokemon = $derived(
    member ? resolveBattleForm(member).pokemon : opponent.name
  )}
  <div class="flex items-center gap-1">
    <OpponentPicker
      {pokemon}
      names={opponent.names}
      recentIds={opponent.recentIds}
      current={opponent.name}
      own={own?.pokemon}
      onchoose={pick}
      oncompare={own ? compare : undefined}
    />
    {#if member}
      {const speed = $derived(
        own ? rows[0]?.opposing : battleSpeed(member, conditions)
      )}
      <button
        type="button"
        class="tap flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2 py-1 text-start"
        aria-label="Edit opposing Pokémon: {pokemon}"
        aria-describedby="{id}-opponent"
        onclick={() => edit(null)}
      >
        <span class="min-w-0 flex-1">
          <span class="block font-bold wrap-anywhere">{pokemon}</span>
          <span id="{id}-opponent" class="provenance block">
            {setLine([
              member.nature ?? 'Neutral nature',
              speed !== undefined && `${speed} Speed`,
              member.item ?? 'No item',
              opponent.edited && 'Edited',
            ])}
          </span>
        </span>
        <ChevronRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
    {:else}
      <div class="min-w-0 flex-1 px-2 py-1">
        <p class="font-bold wrap-anywhere">{pokemon}</p>
        <p class="provenance">No set on record.</p>
      </div>
    {/if}
  </div>
{/snippet}

<TeamToolModal
  title="Matchups"
  {members}
  {focus}
  onfocus={show}
  showTeam={!editor}
  {onback}
  {error}
  {onclose}
>
  <div bind:this={root} class="min-w-0">
    {#if editor && opponent.member}
      {#key editor}
        <OpponentEditor
          {opponent}
          member={opponent.member}
          {teams}
          {currentRegulation}
          slot={editor.slot}
          own={own?.pokemon}
          onchoose={pick}
          oncompare={own ? compare : undefined}
        />
      {/key}
    {/if}
    <div hidden={!!editor} class="min-w-0 space-y-3">
      {#if !opponent.name}
        {#if !own}
          <p class="provenance max-w-[68ch]">
            Pick an opposing Pokémon to see how each of your Pokémon fares
            against its most common set.
          </p>
        {/if}
        <OpponentList
          names={opponent.names}
          recentIds={opponent.recentIds}
          onchoose={choose}
          instead={own ? mostUsed : undefined}
        />
      {:else if comparing}
        {@render mostUsed()}
      {:else}
        {@render opponentRow(opponent.battler)}
      {/if}
      {#if opponent.battler && !comparing}
        {const member = $derived(opponent.battler)}
        {#if hasConditions}
          {@render conditionToggles(member)}
        {/if}
        {#if own}
          {const row = $derived(rows[0])}
          {const ownForm = $derived(resolveBattleForm(own))}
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
                {const index = $derived(focus)}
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
                onopen={() => show(index)}
              />
            {/each}
          </ul>
        {/if}
      {/if}
    </div>
  </div>
</TeamToolModal>
