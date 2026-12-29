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
    {const value = $derived(evs?.[stat] ?? 0)}
    <span
      class={(baseline ? value !== baseline[stat] : value)
        ? ''
        : 'font-normal text-muted'}
    >
      <span class="relative">
        {value}{#if shift?.raised === stat}<ChevronsUp
            class="absolute top-1/2 left-full size-3 -translate-y-1/2 text-error-content"
          />{/if}{#if shift?.lowered === stat}<ChevronsDown
            class="absolute top-1/2 left-full size-3 -translate-y-1/2 text-info-content"
          />{/if}
      </span>
    </span>
  {/each}
</span>
