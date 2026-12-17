<script lang="ts">
  import type { Member } from '#lib/catalog.js';
  import { createCurrentSetRegistry } from '#lib/current-set-registry.svelte.js';
  import { copiesFor, type TeamScope } from '#lib/current-sets.js';
  import { copyVpCost, formatVp } from '#lib/vp-cost.js';

  let {
    member,
    scope,
    class: className = '',
  }: { member: Member; scope?: TeamScope; class?: string } = $props();
  const currentSets = createCurrentSetRegistry();
  const cost = $derived(
    currentSets.sets ? copyVpCost(currentSets.sets, member, scope) : null
  );
  const copies = $derived(
    currentSets.sets ? copiesFor(currentSets.sets, member, scope).length : 0
  );
</script>

{#if cost}
  <p class="provenance {className}" data-set-vp>
    {formatVp(cost.vp)} to change in game{copies > 1
      ? ` · closest of ${copies} recorded sets`
      : ''}{cost.recorded ? '' : ' · no in-game set recorded'}
  </p>
{/if}
