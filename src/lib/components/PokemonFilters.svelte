<script lang="ts">
  import type { Snippet } from 'svelte';
  import Filter from '@lucide/svelte/icons/filter';
  import X from '@lucide/svelte/icons/x';
  import {
    browsePokemon,
    browsePokemonNames,
    pokemonId,
  } from '#lib/pokemon-names.js';
  import {
    getMemberOptions,
    type MemberFilter,
    type Team,
  } from '#lib/catalog.js';
  import Modal from '#lib/components/Modal.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import RemovableChip from '#lib/components/RemovableChip.svelte';
  import { Button } from '#lib/components/ui/button/index.js';

  let {
    teams,
    filters,
    onchange,
    controls,
    actions,
    onclear,
    toggles = [],
  }: {
    teams: Team[];
    filters: MemberFilter[];
    onchange: (filters: MemberFilter[]) => void;
    controls?: Snippet;
    actions?: Snippet;
    onclear?: () => void;
    toggles?: { label: string; onremove: () => void }[];
  } = $props();

  const allPokemon = $derived(browsePokemonNames(teams));
  const selectedPokemon = $derived(
    new Set(filters.map((filter) => pokemonId(filter.pokemon)))
  );
  const availablePokemon = $derived(
    allPokemon.filter((pokemon) => !selectedPokemon.has(pokemonId(pokemon)))
  );
  let open = $state(false);
  const count = $derived(
    filters.reduce(
      (sum, { item, ability, move }) =>
        sum +
        Number(!!item.trim()) +
        Number(!!ability.trim()) +
        Number(!!move.trim()),
      0
    ) + toggles.length
  );

  function addPokemon(pokemon: string) {
    pokemon = browsePokemon(pokemon);
    if (filters.length >= 6 || selectedPokemon.has(pokemonId(pokemon))) return;
    onchange([...filters, { pokemon, item: '', ability: '', move: '' }]);
  }

  function updateMember(
    index: number,
    field: 'item' | 'ability' | 'move',
    value: string
  ) {
    onchange(
      filters.map((filter, i) =>
        i === index ? { ...filter, [field]: value } : filter
      )
    );
  }
</script>

{#snippet constraint(
  index: number,
  filter: MemberFilter,
  field: 'item' | 'ability' | 'move',
  title: string,
  kind: 'item' | 'text' | 'move',
  options: string[]
)}
  <div class={['min-w-0', field === 'move' && 'col-span-2 sm:col-span-1']}>
    <p class="term">{title}</p>
    <div class="mt-1 flex min-h-11 items-center">
      {#if filter[field]}
        <RemovableChip
          label={filter[field]}
          onremove={() => updateMember(index, field, '')}
        >
          <span class="truncate">{filter[field]}</span>
        </RemovableChip>
      {:else}
        <div class="min-w-0 flex-1">
          <PokemonPicker
            {kind}
            {options}
            portal={false}
            label={`${title} for ${filter.pokemon}`}
            placeholder={`Any ${field}`}
            empty="No matches."
            onselect={(value) => updateMember(index, field, value)}
          />
        </div>
      {/if}
    </div>
  </div>
{/snippet}

<div class="mt-3 flex items-center gap-1">
  <div class="min-w-0 flex-1">
    <span class="sr-only" aria-live="polite">
      {filters.length} of 6 Pokémon selected
    </span>
    <PokemonPicker
      options={availablePokemon}
      onselect={addPokemon}
      disabled={filters.length >= 6}
    />
  </div>
  {@render actions?.()}
  {#if controls}
    <Button
      type="button"
      variant="quiet"
      class="shrink-0 max-sm:h-11 max-sm:min-w-11 max-sm:px-1"
      aria-haspopup="dialog"
      onclick={() => (open = true)}
    >
      <Filter class="size-4" aria-hidden="true" />
      <span class="max-sm:sr-only">Filters</span>
      {#if count}<span class="badge badge-soft badge-sm badge-primary">
          {count}
        </span>{/if}
    </Button>
  {/if}
</div>

{#if filters.length || toggles.length}
  <ul class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-3">
    {#each filters as filter, index (filter.pokemon)}
      {const count = $derived(
        [filter.item, filter.ability, filter.move].filter(Boolean).length
      )}
      <li class="max-w-full min-w-0">
        <RemovableChip
          label={filter.pokemon}
          onremove={() => onchange(filters.filter((_, i) => i !== index))}
        >
          <SpeciesLabel
            pokemon={filter.pokemon}
            spriteSize={24}
            textClass="truncate"
          />
          {#if count}
            <span class="sr-only">
              , {count}
              {count === 1 ? 'constraint' : 'constraints'}
            </span>
          {/if}
        </RemovableChip>
      </li>
    {/each}
    {#each toggles as toggle (toggle.label)}
      <li class="max-w-full min-w-0">
        <RemovableChip label={toggle.label} onremove={toggle.onremove}>
          <span class="truncate">{toggle.label}</span>
        </RemovableChip>
      </li>
    {/each}
    {#if onclear}
      <li>
        <Button
          type="button"
          variant="quiet"
          size="dense"
          class="hit-area text-detail"
          onclick={onclear}
        >
          Clear filters
        </Button>
      </li>
    {/if}
  </ul>
{/if}

{#if open}
  <Modal title="Filters" onclose={() => (open = false)}>
    <div class="space-y-3">
      {@render controls?.()}
      {#each filters as filter, index (filter.pokemon)}
        {const items = $derived(
          getMemberOptions(teams, filter.pokemon, 'item')
        )}
        {const abilities = $derived(
          getMemberOptions(teams, filter.pokemon, 'ability')
        )}
        {const moves = $derived(
          getMemberOptions(teams, filter.pokemon, 'move')
        )}
        <div
          role="group"
          aria-label={`${filter.pokemon} constraints`}
          class="min-w-0 space-y-2 border-t border-base-300 pt-3 first:border-t-0 first:pt-0"
        >
          <div class="flex min-w-0 items-center justify-between gap-2">
            <span class="min-w-0 text-sm font-semibold wrap-break-word">
              <SpeciesLabel pokemon={filter.pokemon} spriteSize={24} />
            </span>
            <Button
              type="button"
              variant="quiet"
              size="icon-compact"
              class="shrink-0"
              aria-label={`Remove ${filter.pokemon}`}
              onclick={() => onchange(filters.filter((_, i) => i !== index))}
            >
              <X class="size-4" aria-hidden="true" />
            </Button>
          </div>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {@render constraint(
              index,
              filter,
              'item',
              'Held item',
              'item',
              items
            )}
            {@render constraint(
              index,
              filter,
              'ability',
              'Ability',
              'text',
              abilities
            )}
            {@render constraint(index, filter, 'move', 'Move', 'move', moves)}
          </div>
        </div>
      {:else}
        <p class="provenance">
          Add a Pokémon filter first to filter by its item, ability, or move.
        </p>
      {/each}
    </div>
  </Modal>
{/if}
