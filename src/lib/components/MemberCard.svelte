<script lang="ts">
  import type { Snippet } from 'svelte';
  import Pencil from '@lucide/svelte/icons/pencil';
  import type { Member } from '#lib/catalog.js';
  import ItemIcon from '#lib/components/ItemIcon.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SpreadStrip from '#lib/components/SpreadStrip.svelte';
  import TypeBadge from '#lib/components/TypeBadge.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    getMoveType,
    getPokemonTypes,
    typeBand,
    typeFill,
    type PokemonType,
  } from '#lib/types.js';

  export type EditableSetField =
    'set' | 'pokemon' | 'item' | 'ability' | 'nature' | 'spread' | 'moves';

  interface Props {
    member: Member;
    onopen?: () => void;
    onedit?: (field: EditableSetField, moveIndex?: number) => void;
    actions?: Snippet;
    disabled?: boolean;
    openButton?: HTMLButtonElement | null;
  }

  let {
    member,
    onopen,
    onedit,
    actions,
    disabled = false,
    openButton = $bindable(null),
  }: Props = $props();
  const types = $derived(getPokemonTypes(member.pokemon));
  const band = $derived(typeBand(types));
  function clickablePlate(node: HTMLElement) {
    const handleClick = (event: MouseEvent) => {
      const button =
        event.target instanceof Element && event.target.closest('button');
      if (button && button !== openButton) return;
      if (!onedit && onopen && !disabled) {
        openButton?.focus({ preventScroll: true });
        onopen();
      }
    };
    node.addEventListener('click', handleClick);
    return {
      destroy() {
        node.removeEventListener('click', handleClick);
      },
    };
  }
</script>

{#snippet abilityContent()}
  {#if member.ability?.trim()}
    <span
      class="line-clamp-2 min-w-0 text-detail leading-tight font-semibold wrap-break-word"
      title={member.ability}
    >
      <span class="sr-only">Ability: </span>{member.ability}
    </span>
  {:else}
    <span class="text-xs text-muted">Unknown ability</span>
  {/if}
{/snippet}

{#snippet itemContent()}
  <ItemIcon item={member.item ?? ''} size={24} />
  {#if member.item?.trim()}<span class="sr-only">Item: {member.item}</span>{/if}
{/snippet}

{#snippet moveContent(move: string, type: PokemonType | null)}
  {#if type}<TypeBadge {type} size="md" />{/if}
  <span
    class="line-clamp-2 min-w-0 flex-1 font-medium wrap-anywhere"
    title={move || undefined}
  >
    {move || (member.moves.length ? 'Empty' : 'Unknown')}
  </span>
{/snippet}

<div
  use:clickablePlate
  class="plate flex {onedit || actions
    ? 'h-[24rem]'
    : 'h-[21rem]'} min-h-max min-w-0 flex-col leading-[1.4] text-base-content {!onedit &&
  onopen &&
  !disabled
    ? 'cursor-pointer'
    : ''}"
  style:background={band}
>
  <div class="min-w-0 px-2.5 pt-1 pb-2">
    <div class="flex min-h-7 min-w-0 items-center justify-between gap-1.5">
      {#if onedit}
        <button
          bind:this={openButton}
          type="button"
          class="-my-2 h-11 min-w-0 flex-1 truncate rounded-field text-start text-detail font-bold text-base-content disabled:pointer-events-none disabled:opacity-50"
          aria-label={`Edit ${member.pokemon}`}
          data-set-field="pokemon"
          title={member.pokemon}
          {disabled}
          onclick={() => onedit('pokemon')}
        >
          {member.pokemon}
        </button>
      {:else if onopen}
        <button
          bind:this={openButton}
          type="button"
          class="-my-2 h-11 min-w-0 flex-1 truncate rounded-field text-start text-detail font-bold text-base-content disabled:pointer-events-none disabled:opacity-50"
          aria-label={`View full set for ${member.pokemon}`}
          data-set-field="set"
          title={member.pokemon}
          {disabled}
        >
          {member.pokemon}
        </button>
      {:else}
        <p
          class="min-w-0 flex-1 truncate text-detail font-bold text-base-content"
          title={member.pokemon}
        >
          {member.pokemon}
        </p>
      {/if}
      {#if member.item?.trim()}
        {#if onedit}
          <button
            type="button"
            data-set-field="item"
            class="hit-area grid size-7 shrink-0 place-items-center rounded-field hover:bg-base-100/60 disabled:pointer-events-none disabled:opacity-50"
            aria-label={`Edit ${member.pokemon} item`}
            title={member.item}
            {disabled}
            onclick={() => onedit('item')}
          >
            {@render itemContent()}
          </button>
        {:else}
          <span
            class="grid size-7 shrink-0 place-items-center"
            title={member.item}
          >
            {@render itemContent()}
          </span>
        {/if}
      {/if}
    </div>
    <div
      class="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2"
    >
      {#if onedit}
        <button
          type="button"
          class="grid size-14 place-items-center rounded-field hover:bg-base-100/60 disabled:pointer-events-none disabled:opacity-50"
          aria-label={`Edit ${member.pokemon}`}
          {disabled}
          onclick={() => onedit('pokemon')}
        >
          <PokemonSprite pokemon={member.pokemon} size={56} />
        </button>
        <button
          type="button"
          data-set-field="ability"
          class="flex min-h-11 min-w-0 items-center rounded-field px-1 text-start hover:bg-base-100/60 disabled:pointer-events-none disabled:opacity-50"
          aria-label={`Edit ${member.pokemon} ability`}
          {disabled}
          onclick={() => onedit('ability')}
        >
          {@render abilityContent()}
        </button>
      {:else}
        <span aria-hidden="true" class="grid size-14 place-items-center">
          <PokemonSprite pokemon={member.pokemon} size={56} />
        </span>
        {@render abilityContent()}
      {/if}
    </div>
  </div>

  <div class="flex min-w-0 flex-1 flex-col gap-1.5 px-2.5 py-2">
    {#if onedit}
      <button
        type="button"
        data-set-field="spread"
        class="hit-area flex min-h-9 w-full min-w-0 flex-col justify-center gap-0.5 rounded-field border border-base-300 bg-base-200 px-1 py-1 text-start hover:bg-base-200/70 disabled:pointer-events-none disabled:opacity-50"
        aria-label={`Edit ${member.pokemon} EV spread and nature`}
        {disabled}
        onclick={() => onedit('spread')}
      >
        <SpreadStrip spread={member.spread} nature={member.nature} />
      </button>
    {:else}
      <div
        class="flex min-h-9 min-w-0 flex-col justify-center gap-0.5 rounded-field border border-base-300 bg-base-200 px-1 py-1"
      >
        <SpreadStrip spread={member.spread} nature={member.nature} />
      </div>
    {/if}

    <ol role="list" class="mt-auto grid min-w-0 gap-1 text-sm leading-[1.2]">
      {#each [0, 1, 2, 3] as index (index)}
        {@const move = member.moves[index]?.trim() ?? ''}
        {@const type = move ? getMoveType(move) : null}
        <li class="min-w-0">
          {#if onedit}
            <button
              type="button"
              data-set-field={index === 0 ? 'moves' : undefined}
              data-move-slot={index}
              class="hit-area flex min-h-9 w-full min-w-0 items-center gap-2 rounded-field px-2.5 py-1 text-start text-base-content disabled:pointer-events-none disabled:opacity-50"
              style={typeFill(type, true)}
              aria-label={`Edit ${member.pokemon} move ${index + 1}: ${move || (member.moves.length ? 'Empty' : 'Unknown')}`}
              {disabled}
              onclick={() => onedit('moves', index)}
            >
              {@render moveContent(move, type)}
            </button>
          {:else}
            <div
              class="flex min-h-9 w-full min-w-0 items-center gap-2 rounded-field px-2.5 py-1 text-start text-base-content"
              style={typeFill(type, true)}
            >
              {@render moveContent(move, type)}
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  </div>
  {#if onedit || actions}
    <div class="grid min-w-0 grid-cols-3 gap-1 px-2.5 py-1">
      {#if onedit}
        <Button
          variant="quiet"
          class="h-9 w-full min-w-0 justify-start p-0 px-1 max-md:h-10 max-md:min-h-10"
          aria-label={`Edit ${member.pokemon} set`}
          title="Edit set"
          {disabled}
          onclick={() => onedit('ability')}
        >
          <Pencil class="size-4" aria-hidden="true" />
        </Button>
      {/if}
      {#if actions}{@render actions()}{/if}
    </div>
  {/if}
</div>
