<script lang="ts">
  import type { Snippet } from 'svelte';
  import Search from '@lucide/svelte/icons/search';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { normalize } from '#lib/catalog.js';
  import { pokemonId } from '#lib/pokemon-names.js';

  interface Props {
    names: string[];
    recentIds: string[];
    current?: string;
    onchoose: (pokemon: string) => void;
    own?: string;
    oncompare?: () => void;
    instead?: Snippet;
  }

  let {
    names,
    recentIds,
    current = '',
    onchoose,
    own = '',
    oncompare,
    instead,
  }: Props = $props();
  let search = $state('');
  let visible = $state(20);
  const query = $derived(normalize(search));
  const filtered = $derived(
    names.filter((pokemon) => normalize(pokemon).includes(query))
  );
  const currentId = $derived(pokemonId(current));
</script>

<div class="flex min-h-0 min-w-0 flex-col gap-2">
  <div class="field shrink-0">
    <Search class="size-5 shrink-0 text-base-content/70" aria-hidden="true" />
    <input
      aria-label="Opposing Pokémon"
      placeholder="Find an opposing Pokémon…"
      bind:value={search}
      oninput={() => (visible = 20)}
      class="min-w-0 flex-1 bg-transparent text-base focus:outline-none"
    />
  </div>
  {#if instead && !query}
    {@render instead()}
  {:else}
    <div class="min-h-0 overflow-y-auto">
      <SuggestionList
        id="matchup-pokemon"
        label="Opposing Pokémon list"
        count={filtered.length}
        empty="No matching Pokémon."
        hasMore={filtered.length > visible}
        moreLabel="Show 20 more"
        onshowmore={() => (visible += 20)}
        class="mt-0"
      >
        {#if oncompare && !query}
          <SuggestionRow
            label="Most used Pokémon"
            primary="Most used Pokémon"
            secondary="{own} against each one"
            onclick={oncompare}
          />
        {/if}
        {#each filtered.slice(0, visible) as pokemon (pokemon)}
          {const id = $derived(pokemonId(pokemon))}
          <SuggestionRow
            label={'Pick ' + pokemon}
            primary={pokemon}
            secondary={recentIds.includes(id) ? 'Recent' : ''}
            glyph={{ kind: 'pokemon', value: pokemon }}
            selected={id === currentId}
            onclick={() => onchoose(pokemon)}
          />
        {/each}
      </SuggestionList>
    </div>
  {/if}
</div>
