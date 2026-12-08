<script lang="ts">
  import type { BenchmarkCell } from '#lib/matchups.js';

  let { cells, label }: { cells: BenchmarkCell[]; label: string } = $props();
</script>

<dl
  aria-label={label}
  class="grid grid-cols-2 divide-x divide-base-300 text-sm"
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
        {#each cell.lines as line, index (index)}<span class="block">
            {line}
          </span>{/each}
      </dd>
    </div>
  {/each}
</dl>
