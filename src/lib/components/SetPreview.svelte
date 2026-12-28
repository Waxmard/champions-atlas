<script lang="ts">
  import { onMount } from 'svelte';
  import type { Member } from '#lib/catalog.js';
  import SetDetails from '#lib/components/SetDetails.svelte';

  interface Props {
    title: string;
    member: Member;
  }

  let { title, member }: Props = $props();
  let root = $state<HTMLDivElement>();
  let heading = $state<HTMLHeadingElement>();

  onMount(() => {
    if (root?.parentElement) root.parentElement.scrollTop = 0;
    heading?.focus({ preventScroll: true });
  });
</script>

<div bind:this={root} class="enter-fade min-w-0 space-y-3">
  <h3
    bind:this={heading}
    tabindex="-1"
    class="term sticky top-0 z-10 min-w-0 bg-base-100 py-2 wrap-anywhere"
  >
    {title}
  </h3>
  <SetDetails {member} />
</div>
