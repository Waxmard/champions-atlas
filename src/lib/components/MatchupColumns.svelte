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
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  let {
    cells,
    label,
    choosable,
    choosing,
    onchoose,
  }: {
    cells: MatchupCell[];
    label: string;
    choosable: Record<MatchupCell['kind'], boolean>;
    choosing: MatchupCell['kind'] | null;
    onchoose: (kind: MatchupCell['kind']) => void;
  } = $props();
</script>

{#snippet lines(cell: MatchupCell)}
  <span class="block text-sm leading-snug font-bold {cellTones[cell.tone]}">
    {cell.outcome}
  </span>
  {#if cell.move}
    <span class="mt-1 flex items-center gap-1 text-sm leading-snug">
      <span class="min-w-0">{cell.move}</span>
      {#if choosable[cell.kind]}
        <ChevronDown
          class="size-4 shrink-0 text-muted transition-transform {choosing ===
          cell.kind
            ? 'rotate-180'
            : ''}"
          aria-hidden="true"
        />
      {/if}
    </span>
    <span class="block text-body leading-snug font-bold tabular-nums">
      {cell.damage}
    </span>
  {/if}
{/snippet}

<dl aria-label={label} class="grid grid-cols-2 gap-1">
  {#each cells as cell (cell.kind)}
    <div
      class="relative min-w-0 rounded-field px-2 py-1.5 {choosable[cell.kind]
        ? 'tap'
        : ''}"
    >
      <dt class="text-tiny font-bold text-muted">{cell.label}</dt>
      <dd class="min-w-0 wrap-anywhere">
        {#if choosable[cell.kind]}
          <button
            type="button"
            class="block min-h-11 w-full text-start after:absolute after:inset-0"
            aria-expanded={choosing === cell.kind}
            aria-label={`Change ${cell.label} move: ${cell.move}`}
            onclick={() => onchoose(cell.kind)}
          >
            {@render lines(cell)}
          </button>
        {:else}
          {@render lines(cell)}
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
