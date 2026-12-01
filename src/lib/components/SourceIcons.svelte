<script lang="ts" module>
  import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Star from '@lucide/svelte/icons/star';

  export const SOURCE_ICONS = [
    {
      key: 'original',
      icon: RotateCcw,
      name: 'Original team',
      text: 'What the original team used.',
    },
    {
      key: 'inGame',
      icon: Gamepad2,
      name: 'In-game set',
      text: 'What your recorded in-game set uses.',
    },
    {
      key: 'favorite',
      icon: Star,
      name: 'Favorite team',
      text: 'What one of your favorite teams uses.',
    },
  ] as const;
</script>

<script lang="ts">
  let {
    original = false,
    inGame = false,
    favorite = false,
  }: { original?: boolean; inGame?: boolean; favorite?: boolean } = $props();
  const shown = $derived({ original, inGame, favorite });
</script>

{#each SOURCE_ICONS as { key, icon: Icon } (key)}
  {#if shown[key]}
    <Icon
      class="size-3.5 shrink-0 {key === 'favorite' ? 'fill-current' : ''}"
      aria-hidden="true"
    />
  {/if}
{/each}
