<script lang="ts">
  import { localImageSrc } from '#lib/assets.js';
  import type { Member } from '#lib/catalog.js';
  import ItemIcon from '#lib/components/ItemIcon.svelte';
  import { getPokemonTypes, typeBand } from '#lib/types.js';
  import PokemonSprite from './PokemonSprite.svelte';

  let {
    name,
    context = '',
    spend = '',
    reserveTitleActions = false,
    isNew = false,
    members,
  }: {
    name: string;
    context?: string;
    spend?: string;
    reserveTitleActions?: boolean;
    isNew?: boolean;
    members: readonly Pick<Member, 'pokemon' | 'item'>[];
  } = $props();
</script>

<div class="mt-1.5 min-w-0 {reserveTitleActions ? 'min-h-11 pe-24' : ''}">
  <h2
    class="w-fit font-display text-lg leading-[1.4] font-bold tracking-tight wrap-anywhere"
  >
    {#if isNew}<span
        role="img"
        aria-label="New"
        class="me-2 inline-block size-2 rounded-full bg-primary align-middle"
      ></span>{/if}{name}
  </h2>
  {#if context || spend}<p class="provenance mt-1 flex flex-wrap gap-x-3">
      {#if context}<span class="wrap-anywhere">
          {context}
        </span>{/if}{#if spend}<span>
          Estimated spend · {spend}
        </span>{/if}
    </p>{/if}
</div>
<ul class="mt-3 grid grid-cols-3 gap-2" aria-label="Team members">
  {#each members as member, index (index)}
    {const types = $derived(getPokemonTypes(member.pokemon))}
    {const band = $derived(typeBand(types))}
    <li class="flex min-w-0 flex-col gap-0.5">
      <p
        class="truncate px-0.5 text-xs leading-tight font-bold text-muted"
        title={member.pokemon}
      >
        {member.pokemon}
      </p>
      <div
        class="plate flex items-center justify-between gap-1 px-2 py-1.5"
        style:background={band}
      >
        <PokemonSprite pokemon={member.pokemon} size={40} />
        {#if member.item?.trim() && localImageSrc('items', member.item)}
          <ItemIcon item={member.item} size={22} />
        {/if}
      </div>
    </li>
  {/each}
</ul>
