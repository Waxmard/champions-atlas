<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import BenchmarkColumns from '#lib/components/BenchmarkColumns.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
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
    catalogState,
    ladderFor,
    ladderSpreadsFor,
    usageFor,
  } from '#lib/catalog-runtime.svelte.js';
  import {
    conditionOptions,
    likelySet,
    matchupCells,
    matchupRows,
    opposingNames,
    type MatchupConditions,
  } from '#lib/matchups.js';
  import { catalogSpreadSuggestions } from '#lib/spread-suggestions.js';
  import { catalogSuggestions } from '#lib/workbench.js';

  let {
    members,
    teams,
    currentRegulation,
  }: { members: Member[]; teams: Team[]; currentRegulation: string } = $props();
  const off: MatchupConditions = {
    tailwind: false,
    theirTailwind: false,
    trickRoom: false,
    weather: null,
  };
  let name = $state(''),
    search = $state(''),
    visible = $state(20),
    itemChoice = $state<string | null>(null),
    spreadIndex = $state(0),
    conditions = $state<MatchupConditions>({ ...off });
  const names = $derived(opposingNames(teams, currentRegulation));
  const filtered = $derived(
    names.filter((pokemon) => normalize(pokemon).includes(normalize(search)))
  );
  const likely = $derived(
    name
      ? likelySet(name, teams, currentRegulation, ladderFor(currentRegulation))
      : null
  );
  const base = $derived(likely?.member ?? null);
  const itemOptions = $derived.by(() => {
    if (!base) return [];
    const others = catalogSuggestions(
      base,
      teams,
      currentRegulation,
      [],
      undefined,
      undefined,
      [],
      usageFor(currentRegulation, base.pokemon)
    )
      .items.map(({ value }) => value)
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
          item: itemChoice ?? base.item,
          nature: spreadOptions[spreadIndex]?.nature ?? base.nature,
          spread: spreadOptions[spreadIndex]?.spread ?? base.spread,
        }
      : null
  );
  const rows = $derived(
    opponent
      ? matchupRows(members, opponent, catalogState.format, conditions)
      : []
  );
  const options = $derived(
    opponent ? conditionOptions(members, opponent) : null
  );
  const pressed =
    'bg-primary text-primary-content hover:bg-primary hover:text-primary-content';

  function choose(pokemon: string) {
    name = pokemon;
    search = '';
    itemChoice = null;
    spreadIndex = 0;
    conditions = { ...off };
  }
  const spreadLabel = (option: {
    nature: string | null;
    spread: string | null;
  }) => `${option.nature ?? 'Neutral nature'} · ${option.spread ?? 'No EVs'}`;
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
  {#if !name}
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
          glyph={{ kind: 'pokemon', value: pokemon }}
          onclick={() => choose(pokemon)}
        />
      {/each}
    </SuggestionList>
  {:else if !base || !opponent}
    <div class="flex items-center gap-2">
      <p class="provenance">No set on record for {name}.</p>
      <Button
        variant="quiet"
        class="ms-auto min-h-11"
        onclick={() => (name = '')}
      >
        Change
      </Button>
    </div>
  {:else}
    {@const form = resolveBattleForm(opponent)}
    <div class="flex items-center gap-2">
      <PokemonSprite pokemon={form.pokemon} />
      <p class="term">{form.pokemon}</p>
      <Button
        variant="quiet"
        class="ms-auto min-h-11"
        onclick={() => (name = '')}
      >
        Change
      </Button>
    </div>
    {#if !(opponent.item && megaStoneTargets(opponent.item))}
      <div class="min-w-0">
        <span class="term" aria-hidden="true">Item</span>
        <select
          aria-label="Item"
          class="select mt-1.5 min-h-11 w-full text-base sm:text-sm"
          value={itemChoice ?? base.item ?? ''}
          onchange={(event) => (itemChoice = event.currentTarget.value || null)}
        >
          {#each itemOptions as option (option)}
            <option value={option}>{option || 'No item'}</option>
          {/each}
        </select>
      </div>
    {/if}
    <div class="min-w-0">
      <span class="term" aria-hidden="true">EV spread</span>
      <select
        aria-label="EV spread"
        class="select mt-1.5 min-h-11 w-full text-base sm:text-sm"
        value={spreadIndex}
        onchange={(event) => (spreadIndex = Number(event.currentTarget.value))}
      >
        {#each spreadOptions as option, index (index)}
          <option value={index}>{spreadLabel(option)}</option>
        {/each}
      </select>
    </div>
    {#if options && (options.tailwind || options.theirTailwind || options.trickRoom || options.weathers.length)}
      <div role="group" aria-label="Conditions" class="flex flex-wrap gap-2">
        {#if options.tailwind}
          {@render toggle(
            `Tailwind (${options.tailwind})`,
            conditions.tailwind,
            () => (conditions.tailwind = !conditions.tailwind)
          )}
        {/if}
        {#if options.theirTailwind}
          {@render toggle(
            'Their Tailwind',
            conditions.theirTailwind,
            () => (conditions.theirTailwind = !conditions.theirTailwind)
          )}
        {/if}
        {#if options.trickRoom}
          {@render toggle(
            'Trick Room',
            conditions.trickRoom,
            () => (conditions.trickRoom = !conditions.trickRoom)
          )}
        {/if}
        {#each options.weathers as { weather, by } (weather)}
          {@render toggle(
            `${weather} (${by})`,
            conditions.weather === weather,
            () =>
              (conditions.weather =
                conditions.weather === weather ? null : weather)
          )}
        {/each}
      </div>
    {/if}
    <p class="provenance max-w-[68ch]">
      Assumes {opponent.item ?? 'no item'} · {form.ability ?? 'no ability'} · {opponent.nature ??
        'neutral nature'} · {opponent.spread ?? 'no EVs'}{likely?.spreadNote &&
      spreadIndex === 0
        ? ` (${likely.spreadNote})`
        : ''}
    </p>
    <ul aria-label="Matchups" class="min-w-0 space-y-2">
      {#each rows as row, index (index)}
        {@const error = resolveBattleForm(row.member).error}
        <li class="surface min-w-0 space-y-1.5 p-2 text-sm">
          <p class="flex items-center gap-2 font-bold wrap-anywhere">
            <PokemonSprite pokemon={row.member.pokemon} />
            {row.member.pokemon}
          </p>
          {#if error}
            <p class="provenance">Can't calculate this set.</p>
          {:else}
            <BenchmarkColumns
              cells={matchupCells(row, conditions.trickRoom)}
              label="Benchmarks for {row.member.pokemon}"
            />
            {#if !row.member.spread}
              <p class="provenance">No EVs set</p>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
