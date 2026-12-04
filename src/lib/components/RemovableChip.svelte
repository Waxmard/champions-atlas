<script lang="ts">
  import type { Snippet } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import { Button } from '#lib/components/ui/button/index.js';

  let {
    label,
    onremove,
    disabled = false,
    children,
  }: {
    label: string;
    onremove: () => void;
    disabled?: boolean;
    children: Snippet;
  } = $props();
</script>

<span
  class="inline-flex h-8 max-w-full min-w-0 items-center rounded-full bg-base-content/8 ps-3 pe-0.5 text-detail font-semibold text-base-content/80"
>
  <span class="flex min-w-0 items-center gap-1.5">{@render children()}</span>
  <Button
    type="button"
    variant="quiet"
    size="icon-compact"
    class="hit-area size-7 shrink-0 rounded-full p-0 max-md:size-7"
    aria-label={`Remove ${label}`}
    {disabled}
    onclick={onremove}
  >
    <X class="size-3.5" aria-hidden="true" />
  </Button>
</span>
