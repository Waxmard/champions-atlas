<script lang="ts">
  import ChevronsDown from '@lucide/svelte/icons/chevrons-down';
  import ChevronsUp from '@lucide/svelte/icons/chevrons-up';
  import {
    CHAMPIONS_STATS,
    natureEffect,
    parseChampionsSpread,
    type ChampionsSpread,
  } from '#lib/paste.js';

  let {
    spread,
    nature,
    baseline = null,
  }: {
    spread: string;
    nature: string | null;
    baseline?: ChampionsSpread | null;
  } = $props();
  const evs = $derived(parseChampionsSpread(spread));
  const shift = $derived(natureEffect(nature));
</script>

<span class="grid grid-cols-6 text-center font-semibold tabular-nums">
  {#each CHAMPIONS_STATS as stat (stat)}
    {@const value = evs?.[stat] ?? 0}
    <span
      class="flex items-center justify-center gap-0.5 {(
        baseline ? value !== baseline[stat] : value
      )
        ? ''
        : 'font-normal text-muted'}"
    >
      {value}{#if shift?.raised === stat}<ChevronsUp
          class="size-3 text-error-content"
        />{/if}{#if shift?.lowered === stat}<ChevronsDown
          class="size-3 text-info-content"
        />{/if}
    </span>
  {/each}
</span>
