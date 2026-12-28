<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import { Popover } from 'bits-ui';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import OpponentList from '#lib/components/OpponentList.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';

  type Props = Omit<ComponentProps<typeof OpponentList>, 'instead'> & {
    pokemon: string;
  };

  let { pokemon, onchoose, oncompare, ...list }: Props = $props();
  let open = $state(false);
  let trigger = $state<HTMLElement | null>(null);

  function choose(name: string) {
    open = false;
    onchoose(name);
  }
  function compare() {
    open = false;
    oncompare?.();
  }
</script>

<Popover.Root bind:open>
  <Popover.Trigger
    bind:ref={trigger}
    aria-label="Change opposing Pokémon"
    class="flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-field bg-base-content/8 px-2 focus-visible:bg-base-content/15 active:bg-base-content/15"
  >
    <PokemonSprite {pokemon} />
    <ChevronDown class="size-4 text-muted" aria-hidden="true" />
  </Popover.Trigger>
  <Popover.Portal disabled>
    <Popover.Content
      aria-label="Choose an opposing Pokémon"
      align="start"
      sideOffset={6}
      collisionPadding={8}
      collisionBoundary={trigger?.closest('dialog') ?? undefined}
      trapFocus={false}
      onOpenAutoFocus={(event) => event.preventDefault()}
      class="popover-motion surface z-50 flex max-h-[min(24rem,var(--bits-popover-content-available-height))] w-72 max-w-[calc(100vw-4rem)] flex-col p-2 shadow-lg [&_.overflow-y-auto]:overscroll-contain"
    >
      <OpponentList
        {...list}
        onchoose={choose}
        oncompare={oncompare && compare}
      />
    </Popover.Content>
  </Popover.Portal>
</Popover.Root>
