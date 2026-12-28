<script lang="ts">
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import type { Member } from '#lib/catalog.js';

  interface Props {
    members: Member[];
    focus: number | null;
    onchange: (index: number | null) => void;
  }

  let { members, focus, onchange }: Props = $props();
  const ringed = 'inset-ring-2 inset-ring-primary';
</script>

<div role="group" aria-label="Your Pokémon" class="grid grid-cols-7 gap-1">
  <button
    type="button"
    class="grid min-h-11 min-w-0 place-items-center rounded-field text-sm font-semibold hover:bg-base-200 {focus ===
    null
      ? ringed
      : ''}"
    aria-label="Show all"
    aria-pressed={focus === null}
    onclick={() => onchange(null)}
  >
    All
  </button>
  {#each members as member, index (index)}
    <button
      type="button"
      class="grid min-h-11 min-w-0 place-items-center rounded-field text-sm font-semibold hover:bg-base-200 {focus ===
      index
        ? ringed
        : ''}"
      aria-label="Show only {member.pokemon}"
      aria-pressed={focus === index}
      title={member.pokemon}
      onclick={() => onchange(index)}
    >
      <PokemonSprite pokemon={member.pokemon} />
    </button>
  {/each}
</div>
