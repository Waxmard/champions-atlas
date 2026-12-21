<script lang="ts">
  import TypeBadge from '#lib/components/TypeBadge.svelte';

  let { type, size = 'md' }: { type: string | null; size?: 'md' | 'lg' } =
    $props();
</script>

{#if type}
  <TypeBadge {type} {size} />
{:else}
  <span
    class="block shrink-0 rounded-full bg-base-300 {size === 'lg'
      ? 'size-6'
      : 'size-4'}"
    aria-hidden="true"
  ></span>
{/if}
