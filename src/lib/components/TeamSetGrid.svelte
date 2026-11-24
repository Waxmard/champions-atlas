<script lang="ts">
  import type { Snippet } from 'svelte';
  import Rows2 from '@lucide/svelte/icons/rows-2';
  import type { Member } from '#lib/catalog.js';
  import MemberCard from '#lib/components/MemberCard.svelte';
  import HelpButton from '#lib/components/HelpButton.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { createCurrentSetRegistry } from '#lib/current-set-registry.svelte.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import { formatVp, teamVpCost, VP_COSTS } from '#lib/vp-cost.js';
  import { teamSetSizeKey } from '#lib/workbench.js';

  let {
    members,
    renderMember,
    onopen,
  }: {
    members: Member[];
    renderMember?: Snippet<[number]>;
    onopen?: (index: number) => void;
  } = $props();
  const currentSets = createCurrentSetRegistry();
  const cost = $derived(
    currentSets.sets
      ? teamVpCost(currentSets.sets, members, catalogState.vpCatalog)
      : null
  );

  function readLarge(): boolean {
    try {
      return localStorage.getItem(teamSetSizeKey) === 'large';
    } catch {
      return false;
    }
  }
  let large = $state(readLarge());
  function setLarge(value: boolean) {
    large = value;
    try {
      localStorage.setItem(teamSetSizeKey, value ? 'large' : 'compact');
    } catch {
      return;
    }
  }
</script>

<div class="mb-2 flex justify-end">
  <Button
    type="button"
    variant="quiet"
    aria-pressed={large}
    onclick={() => setLarge(!large)}
  >
    <Rows2 class="size-4" aria-hidden="true" />
    Large sets
  </Button>
</div>
<div
  class="team-sheet-grid grid min-w-0 items-start gap-3 {large
    ? 'grid-cols-1 lg:grid-cols-2 phone-landscape:grid-cols-2'
    : '[grid-template-columns:repeat(auto-fit,minmax(min(100%,max(9.5rem,45%)),1fr))] lg:grid-cols-3 phone-landscape:grid-cols-3'}"
>
  {#each members as member, index (index)}
    <section
      id={`pokemon-slot-${index}`}
      class="min-w-0"
      aria-label={`${member.pokemon} set`}
    >
      {#if renderMember}
        {@render renderMember(index)}
      {:else}
        <MemberCard
          {member}
          disabled={!onopen}
          onopen={() => onopen?.(index)}
        />
      {/if}
    </section>
  {/each}
</div>
{#if cost}
  <p class="provenance mt-3 flex items-center justify-end gap-1" data-team-vp>
    Estimated spend · {formatVp(cost.total)}
    <HelpButton topic="vp" label="About estimated spend" />
  </p>
  {#if cost.unrecorded}
    <p class="provenance">
      {cost.unrecorded} without a recorded in-game set, estimated at
      {VP_COSTS.unrecorded.toLocaleString('en-US')} VP each
    </p>
  {/if}
  {#if cost.estimated}
    <p class="provenance">
      {cost.estimated} with missing details, priced from the most common catalog set
    </p>
  {/if}
{/if}
