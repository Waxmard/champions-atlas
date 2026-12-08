<script lang="ts">
  import BenchmarkColumns from '#lib/components/BenchmarkColumns.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import { matchupCells, speedLabel, type MatchupRow } from '#lib/matchups.js';

  let {
    pokemon,
    row,
    speed,
    trickRoom = false,
  }: {
    pokemon: string;
    row: MatchupRow;
    speed?: number;
    trickRoom?: boolean;
  } = $props();
</script>

<li class="surface min-w-0 space-y-1.5 p-2 text-sm">
  <p class="flex items-center gap-2 font-bold wrap-anywhere">
    <PokemonSprite {pokemon} />
    <span class="min-w-0 flex-1">{pokemon}</span>
    {#if row.order !== null}
      <span class="provenance shrink-0 font-normal">
        {speedLabel(row, trickRoom)}{speed === undefined ? '' : ` · ${speed}`}
      </span>
    {/if}
  </p>
  {#if resolveBattleForm(row.member).error}
    <p class="provenance">Can't calculate this set.</p>
  {:else}
    <BenchmarkColumns
      cells={matchupCells(row)}
      label="Benchmarks for {pokemon}"
    />
    {#if !row.member.spread}
      <p class="provenance">No EVs set</p>
    {/if}
  {/if}
</li>
