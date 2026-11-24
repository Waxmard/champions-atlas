<script lang="ts">
  import type { Member } from '#lib/catalog.js';
  import { createCurrentSetRegistry } from '#lib/current-set-registry.svelte.js';
  import { copiesOf } from '#lib/current-sets.js';
  import { copyVpCost, formatVp } from '#lib/vp-cost.js';

  let { member, class: className = '' }: { member: Member; class?: string } =
    $props();
  const currentSets = createCurrentSetRegistry();
  const cost = $derived(
    currentSets.sets ? copyVpCost(currentSets.sets, member) : null
  );
  const copies = $derived(
    currentSets.sets ? copiesOf(currentSets.sets, member.pokemon).length : 0
  );
</script>

{#if cost}
  <p class="provenance {className}" data-set-vp>
    {formatVp(cost.vp)} to change in game{copies > 1
      ? ` · closest of ${copies} recorded sets`
      : ''}{cost.recorded ? '' : ' · no in-game set recorded'}
  </p>
{/if}
