<script lang="ts">
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import type { BenchmarkCell } from '#lib/matchups.js';

  let { cells, label }: { cells: BenchmarkCell[]; label: string } = $props();
</script>

<dl
  aria-label={label}
  class="grid grid-cols-3 divide-x divide-base-300 text-sm"
>
  {#each cells as cell (cell.kind)}
    <div
      class="min-w-0 px-2 first:ps-0 last:pe-0 {cell.tone === 'error'
        ? 'text-error-content'
        : cell.tone === 'warning'
          ? 'text-warning-content'
          : ''}"
    >
      <dt class="term">{cell.label}</dt>
      <dd class="provenance min-w-0 wrap-anywhere">
        {#if cell.pokemon}
          <span class="flex flex-wrap items-center gap-x-1 font-bold">
            <PokemonSprite pokemon={cell.pokemon} size={24} /><span
              class="min-w-0 wrap-break-word"
            >
              {cell.pokemon}
            </span>
          </span>
        {/if}
        {#each cell.lines as line, index (index)}<span class="block">
            {line}
          </span>{/each}
      </dd>
    </div>
  {/each}
</dl>
