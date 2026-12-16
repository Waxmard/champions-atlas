<script lang="ts">
  import type { Member } from '#lib/catalog.js';
  import Modal from '#lib/components/Modal.svelte';
  import SetDetails from '#lib/components/SetDetails.svelte';
  import SetVpCost from '#lib/components/SetVpCost.svelte';
  import type { TeamScope } from '#lib/current-sets.js';

  let {
    member,
    scope,
    onclose,
  }: { member: Member; scope?: TeamScope; onclose: () => void } = $props();
</script>

<Modal title={`${member.pokemon} set`} closeLabel="Close" {onclose}>
  <SetDetails {member} />
  <SetVpCost {member} {scope} class="mt-3" />
</Modal>
