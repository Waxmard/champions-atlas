<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ResolvedPathname } from '$app/types';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';

  interface Props {
    href: ResolvedPathname;
    label: string;
    onclick?: (event: MouseEvent) => void;
    children?: Snippet;
  }

  let { href, label, onclick, children }: Props = $props();
</script>

<div
  class="bleed sticky top-[var(--app-header-height,0px)] z-30 flex items-center border-b border-base-300 bg-base-200 py-1 phone-landscape:py-0"
>
  <a
    data-swipe-back
    {href}
    {onclick}
    class="provenance me-auto inline-flex min-h-11 items-center gap-2 text-detail outline-none hover:text-base-content phone-landscape:min-h-9"
  >
    <ArrowLeft class="size-4" aria-hidden="true" />
    Back to {label}
  </a>
  {@render children?.()}
</div>
