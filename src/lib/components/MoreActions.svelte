<script lang="ts">
  import type { Snippet } from 'svelte';
  import { DropdownMenu } from 'bits-ui';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import { Button } from '#lib/components/ui/button/index.js';

  interface Props {
    id?: string;
    onCloseAutoFocus?: (event: Event) => void;
    children: Snippet;
  }

  let { id, onCloseAutoFocus, children }: Props = $props();
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger {id}>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="quiet"
        size="icon-compact"
        class="min-h-11 min-w-11 phone-landscape:min-h-9"
        aria-label="More actions"
      >
        <Ellipsis class="size-4" aria-hidden="true" />
      </Button>
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Portal>
    <DropdownMenu.Content
      side="bottom"
      align="end"
      sideOffset={8}
      {onCloseAutoFocus}
      class="surface popover-motion z-50 min-w-48 p-1 text-base-content shadow-lg outline-none"
    >
      {@render children()}
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
