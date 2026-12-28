<script lang="ts" module>
  import type { MatchupCell } from '#lib/matchups.js';

  export const cellTones: Record<MatchupCell['tone'], string> = {
    '': '',
    success: 'text-success-content',
    warning: 'text-warning-content',
    error: 'text-error-content',
  };
</script>

<script lang="ts">
  let { cells, label }: { cells: MatchupCell[]; label: string } = $props();
</script>

<dl aria-label={label} class="grid grid-cols-2 gap-1">
  {#each cells as cell (cell.kind)}
    <div class="min-w-0 px-2 py-1.5">
      <dt class="text-tiny font-bold text-muted">{cell.label}</dt>
      <dd class="min-w-0 wrap-anywhere">
        <span
          class="block text-sm leading-snug font-bold {cellTones[cell.tone]}"
        >
          {cell.outcome}
        </span>
        {#if cell.move}
          <span class="mt-1 block text-sm leading-snug">{cell.move}</span>
          <span class="block text-body leading-snug font-bold tabular-nums">
            {cell.damage}
          </span>
        {/if}
        {#if cell.tags.length}
          <span class="mt-1 flex flex-wrap gap-1">
            {#each cell.tags as tag (tag)}
              <span
                class="rounded-full bg-base-content/8 px-1.5 text-tiny font-bold text-base-content/80"
              >
                {tag}
              </span>
            {/each}
          </span>
        {/if}
      </dd>
    </div>
  {/each}
</dl>
