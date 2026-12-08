<script lang="ts">
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { browsePokemonNames, resolveBattleForm } from '#lib/battle-forms.js';
  import { isDamaging, type Hit } from '#lib/battle-calc.js';
  import { megaStoneTargets, type Member, type Team } from '#lib/catalog.js';
  import {
    catalogState,
    ladderFor,
    ladderSpreadsFor,
    usageFor,
  } from '#lib/catalog-runtime.svelte.js';
  import {
    conditionOptions,
    matchupRows,
    type MatchupConditions,
  } from '#lib/matchups.js';
  import { catalogSpreadSuggestions } from '#lib/spread-suggestions.js';
  import { commonSet } from '#lib/swap-suggestions.js';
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
    itemChoice = $state<string | null>(null),
    spreadIndex = $state(0),
    move = $state<string | null>(null),
    conditions = $state<MatchupConditions>({ ...off });
  const names = $derived(
    browsePokemonNames(
      teams.filter((team) => team.regulation === currentRegulation)
    )
  );
  const base = $derived(
    name
      ? commonSet(name, teams, currentRegulation, ladderFor(currentRegulation))
      : null
  );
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
  const moves = $derived(base?.moves.filter(isDamaging) ?? []);
  const rows = $derived(
    opponent
      ? matchupRows(members, opponent, move, catalogState.format, conditions)
      : []
  );
  const options = $derived(
    opponent ? conditionOptions(members, opponent) : null
  );
  const pressed =
    'bg-primary text-primary-content hover:bg-primary hover:text-primary-content';

  function choose(pokemon: string) {
    name = pokemon;
    itemChoice = null;
    spreadIndex = 0;
    move = null;
    conditions = { ...off };
  }
  const spreadLabel = (option: {
    nature: string | null;
    spread: string | null;
  }) => `${option.nature ?? 'Neutral nature'} · ${option.spread ?? 'No EVs'}`;
  const tone = (hit: Hit) =>
    hit.min >= 100
      ? 'text-error-content'
      : hit.max >= 100
        ? 'text-warning-content'
        : '';
</script>

{#snippet hitLine(verb: string, hit: Hit)}
  <p class={tone(hit)}>
    {verb}
    {hit.move}: {hit.min}–{hit.max}%{hit.priority > 0
      ? ' · priority'
      : ''}{hit.ko ? ` · ${hit.ko}` : ''}
  </p>
{/snippet}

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
  <PokemonPicker
    portal={false}
    options={names}
    onselect={choose}
    label="Opposing Pokémon"
    placeholder="Find an opposing Pokémon…"
    disabledPlaceholder=""
  />
  {#if !name}
    <p class="provenance max-w-[68ch]">
      Pick an opposing Pokémon to see how each of your Pokémon fares against its
      most common set.
    </p>
  {:else if !base || !opponent}
    <p class="provenance">No set on record for {name}.</p>
  {:else}
    {@const form = resolveBattleForm(opponent)}
    <p class="term">{form.pokemon}</p>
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
    <div role="group" aria-label="Opposing move" class="flex flex-wrap gap-2">
      {#each [null, ...moves] as option (option ?? '')}
        {@render toggle(
          option ?? 'Strongest',
          move === option,
          () => (move = option)
        )}
      {/each}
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
        'neutral nature'} · {opponent.spread ?? 'no EVs'}
    </p>
    <ul aria-label="Matchups" class="min-w-0 space-y-2">
      {#each rows as row, index (index)}
        {@const error = resolveBattleForm(row.member).error}
        <li class="surface flex min-w-0 items-start gap-2 p-2 text-sm">
          <PokemonSprite pokemon={row.member.pokemon} />
          <div class="min-w-0 flex-1">
            <p class="font-bold wrap-anywhere">
              {row.member.pokemon}
              {#if row.order}
                <span class="provenance font-normal">
                  {row.order === 'tie'
                    ? 'Speed tie'
                    : conditions.trickRoom
                      ? row.order === 'faster'
                        ? 'Moves first'
                        : 'Moves second'
                      : row.order === 'faster'
                        ? 'Faster'
                        : 'Slower'} · {row.speed} vs {row.opposing}
                </span>
              {/if}
            </p>
            {#if error}
              <p class="provenance">Can't calculate this set.</p>
            {:else}
              {#if row.takes}
                {@render hitLine('Takes', row.takes)}
              {:else}
                <p>Takes no damage</p>
              {/if}
              {#if row.deals}
                {@render hitLine('Deals', row.deals)}
              {:else}
                <p>No damaging move</p>
              {/if}
              {#if !row.member.spread}
                <p class="provenance">No EVs set</p>
              {/if}
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>
