<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Member } from '#lib/catalog.js';
  import MemberFilter from '#lib/components/MemberFilter.svelte';
  import Modal from '#lib/components/Modal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';

  interface Props {
    title: string;
    members: Member[];
    focus: number | null;
    onfocus: (index: number | null) => void;
    showTeam?: boolean;
    error?: string;
    actions?: Snippet<[() => void]>;
    onback?: () => void;
    onclose: () => void;
    children: Snippet;
  }

  let {
    title,
    members,
    focus,
    onfocus,
    showTeam = true,
    error = '',
    actions: toolActions,
    onback,
    onclose,
    children,
  }: Props = $props();
</script>

<Modal {title} {onclose} {onback} tall>
  {#snippet actions(close)}
    {#if toolActions}
      {@render toolActions(close)}
    {:else}
      <div class="-mx-2.5 flex flex-1 items-center">
        {#if showTeam}
          <div class="min-w-0 flex-1">
            <MemberFilter {members} {focus} onchange={onfocus} />
          </div>
        {/if}
        <Button variant="quiet" class="ms-auto min-h-11" onclick={close}>
          Close
        </Button>
      </div>
    {/if}
  {/snippet}
  {#if error}
    <p
      role="alert"
      class="mb-3 text-sm"
      style="color: var(--color-error-content)"
    >
      {error}
    </p>
  {/if}
  {@render children()}
</Modal>
