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
    oncancel,
    ondone,
  }: {
    pokemon: string;
    member: Member;
    scope?: TeamScope;
    pending: boolean;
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
  <SetVpCost {member} {scope} class="mb-2 phone-landscape:mb-0" />
</div>
<div class="flex items-center gap-2">
  <Button variant="quiet" onpointerdown={keepFocus} onclick={oncancel}>
    Cancel
  </Button>
  <p
    role="status"
    aria-live="polite"
    class="provenance min-w-0 flex-1 text-center"
  >
    {pending ? 'Unsaved input.' : 'Saved on this device.'}
  </p>
  <Button variant="primary" onpointerdown={keepFocus} onclick={ondone}>
    Done
  </Button>
</div>
