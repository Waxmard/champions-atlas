<script lang="ts">
  import BenchmarkColumns from '#lib/components/BenchmarkColumns.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import { matchupCells, type MatchupRow } from '#lib/matchups.js';

  let {
    pokemon,
    row,
    trickRoom = false,
  }: { pokemon: string; row: MatchupRow; trickRoom?: boolean } = $props();
</script>

<li class="surface min-w-0 space-y-1.5 p-2 text-sm">
  <p class="flex items-center gap-2 font-bold wrap-anywhere">
    <PokemonSprite {pokemon} />
    {pokemon}
  </p>
  {#if resolveBattleForm(row.member).error}
    <p class="provenance">Can't calculate this set.</p>
  {:else}
    <BenchmarkColumns
      cells={matchupCells(row, trickRoom)}
      label="Benchmarks for {pokemon}"
    />
    {#if !row.member.spread}
      <p class="provenance">No EVs set</p>
    {/if}
  {/if}
</li>
