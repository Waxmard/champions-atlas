<script lang="ts">
  import SetVpCost from '#lib/components/SetVpCost.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import type { Member } from '#lib/catalog.js';
  import type { TeamScope } from '#lib/current-sets.js';

  let {
    pokemon,
    member,
    scope,
    pending,
    swap,
    oncancel,
    ondone,
  }: {
    pokemon: string;
    member: Member;
    scope?: TeamScope;
    pending: boolean;
    swap: boolean;
    oncancel: () => void;
    ondone: () => void;
  } = $props();

  function keepFocus(event: PointerEvent) {
    event.preventDefault();
  }
</script>

<div
  class="phone-landscape:mb-1.5 phone-landscape:flex phone-landscape:items-center phone-landscape:gap-3"
>
  <span class="hidden min-w-0 phone-landscape:flex">
    <SpeciesLabel {pokemon} spriteSize={20} textClass="provenance truncate" />
  </span>
  <SetVpCost {member} {scope} class="mb-1 phone-landscape:mb-0" />
  <p
    role="status"
    aria-live="polite"
    class="provenance mb-3 phone-landscape:mb-0"
  >
    {pending ? 'Unsaved input.' : 'Saved on this device.'}
  </p>
</div>
<div class="flex flex-wrap justify-end gap-2">
  <Button
    variant="quiet"
    class="me-auto"
    onpointerdown={keepFocus}
    onclick={oncancel}
  >
    Cancel
  </Button>
  <Button variant="primary" onpointerdown={keepFocus} onclick={ondone}>
    {swap ? 'Apply swap' : 'Done'}
  </Button>
</div>
