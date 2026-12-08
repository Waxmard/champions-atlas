<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { twMerge } from '#lib/tw.js';

  interface Props {
    id: string;
    label: string;
    count: number;
    empty?: string;
    moreLabel?: string;
    hasMore?: boolean;
    onshowmore?: () => void;
    class?: string;
    children?: Snippet;
  }

  let {
    id,
    label,
    count,
    empty = 'No matching suggestions.',
    moreLabel = 'Show 5 more',
    hasMore = false,
    onshowmore,
    class: className = '',
    children,
  }: Props = $props();
</script>

<ul
  {id}
  role="list"
  aria-label={label}
  class={twMerge('mt-1 grid grid-cols-1 gap-1', className)}
>
  {#if count === 0}
    <li class="option-row col-span-full text-base-content/70">{empty}</li>
  {:else}
    {@render children?.()}
  {/if}
  {#if hasMore}
    <li class="col-span-full">
      <button
        type="button"
        class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-field px-3 text-sm font-bold text-base-content/70 hover:bg-base-200/70 hover:text-base-content"
        onpointerdown={(event) => event.preventDefault()}
        onclick={onshowmore}
      >
        {moreLabel}
        <ChevronDown class="size-4" aria-hidden="true" />
      </button>
    </li>
  {/if}
</ul>
