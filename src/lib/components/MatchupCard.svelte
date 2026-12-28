<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import X from '@lucide/svelte/icons/x';
  import BenchmarkColumns from '#lib/components/BenchmarkColumns.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import {
    hitSummary,
    matchupCells,
    speedLabel,
    type MatchupCell,
    type MatchupRow,
  } from '#lib/matchups.js';

  let {
    pokemon,
    row,
    speed,
    trickRoom = false,
    note = '',
    onopen,
    onremove,
  }: {
    pokemon: string;
    row: MatchupRow;
    speed?: number;
    trickRoom?: boolean;
    note?: string;
    onopen?: () => void;
    onremove?: () => void;
  } = $props();
  const id = $props.id();
  let picked = $state({ bulk: '', power: '' });
  let choosing = $state<MatchupCell['kind'] | null>(null);
  const takes = $derived(
    row.taken.find(({ move }) => move === picked.bulk) ?? row.takes
  );
  const deals = $derived(
    row.dealt.find(({ move }) => move === picked.power) ?? row.deals
  );
  const choosable = $derived({
    bulk: row.taken.length > 1,
    power: row.dealt.length > 1,
  });
</script>

{#snippet heading()}
  <PokemonSprite {pokemon} />
  <span class="min-w-0 flex-1">{pokemon}</span>
  {#if row.order !== null}
    <span class="provenance shrink-0 font-normal">
      {speedLabel(row, trickRoom)}{speed === undefined ? '' : ` · ${speed}`}
    </span>
  {/if}
{/snippet}

<li class="surface min-w-0 space-y-1.5 p-2 text-sm">
  {#if onopen}
    <button
      type="button"
      class="flex min-h-11 w-full items-center gap-2 rounded-field text-start font-bold wrap-anywhere hover:bg-base-200/70"
      aria-label="Open {pokemon}"
      onclick={onopen}
    >
      {@render heading()}
      <ChevronRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
    </button>
  {:else}
    <p class="flex items-center gap-2 font-bold wrap-anywhere">
      {@render heading()}
      {#if onremove}
        <Button
          variant="quiet"
          size="icon-compact"
          class="hit-area size-7 shrink-0 p-0 max-md:size-7"
          aria-label="Remove benchmark"
          onclick={onremove}
        >
          <X class="size-4" />
        </Button>
      {/if}
    </p>
  {/if}
  {#if resolveBattleForm(row.member).error}
    <p class="provenance">Can't calculate this set.</p>
  {:else}
    <BenchmarkColumns
      cells={matchupCells({ ...row, takes, deals })}
      label="Benchmarks for {pokemon}"
      {choosable}
      {choosing}
      onchoose={(kind) => (choosing = choosing === kind ? null : kind)}
    />
    {#if choosing && choosable[choosing]}
      {@const kind = choosing}
      {@const options = kind === 'bulk' ? row.taken : row.dealt}
      {@const shown = kind === 'bulk' ? takes : deals}
      <SuggestionList
        {id}
        label={kind === 'bulk' ? 'Takes moves' : 'Deals moves'}
        count={options.length}
      >
        {#each options as hit (hit.move)}
          <SuggestionRow
            label={'Use ' + hit.move}
            glyph={{ kind: 'move', value: hit.move }}
            primary={hit.move}
            secondary={hitSummary(hit)}
            selected={hit.move === shown?.move}
            onclick={() => {
              picked[kind] = hit.move;
              choosing = null;
            }}
          />
        {/each}
      </SuggestionList>
    {/if}
    {#if !row.member.spread}
      <p class="provenance">No EVs set</p>
    {/if}
  {/if}
  {#if note}
    <p class="provenance">{note}</p>
  {/if}
</li>
