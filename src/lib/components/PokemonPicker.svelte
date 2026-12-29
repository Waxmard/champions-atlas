<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { Combobox } from 'bits-ui';
  import Search from '@lucide/svelte/icons/search';
  import { normalize } from '#lib/catalog.js';
  import SpeciesLabel from './SpeciesLabel.svelte';
  import ItemIcon from './ItemIcon.svelte';
  import TypeMark from './TypeMark.svelte';
  import { getMoveType } from '#lib/types.js';

  let {
    options,
    onselect,
    disabled = false,
    label = 'Add Pokémon filter',
    placeholder = 'Find a Pokémon…',
    disabledPlaceholder = 'Six Pokémon selected',
    portal = true,
    row,
    kind = 'pokemon',
    empty = 'No matching Pokémon.',
    effect,
  }: {
    options: string[];
    onselect: (pokemon: string) => void;
    disabled?: boolean;
    label?: string;
    placeholder?: string;
    disabledPlaceholder?: string;
    portal?: boolean;
    row?: Snippet<[string]>;
    kind?: 'pokemon' | 'item' | 'move' | 'text';
    empty?: string;
    effect?: (name: string) => string;
  } = $props();
  let search = $state('');
  let selected = $state('');
  let open = $state(false);
  let fieldEl = $state<HTMLDivElement | null>(null);
  const filtered = $derived(
    options.filter((name) => normalize(name).includes(normalize(search)))
  );

  function choose(value: string) {
    if (!value) return;
    onselect(value);
    open = false;
    void tick().then(() => {
      selected = '';
      search = '';
    });
  }
</script>

<Combobox.Root
  type="single"
  bind:open
  bind:value={selected}
  inputValue={search}
  onValueChange={choose}
  {disabled}
>
  <div bind:this={fieldEl} class="field {disabled ? 'opacity-50' : ''}">
    <Search class="size-5 shrink-0 text-base-content/70" aria-hidden="true" />
    <Combobox.Input
      clearOnDeselect
      aria-label={label}
      placeholder={disabled ? disabledPlaceholder : placeholder}
      onfocus={() => {
        if (
          matchMedia('(orientation: landscape) and (max-height: 32rem)').matches
        )
          fieldEl?.scrollIntoView({ block: 'start' });
      }}
      oninput={(event) => {
        search = event.currentTarget.value;
        open = true;
      }}
      class="min-w-0 flex-1 bg-transparent text-base focus:outline-none"
    />
  </div>
  <Combobox.Portal disabled={!portal}>
    <Combobox.Content
      customAnchor={fieldEl}
      collisionBoundary={fieldEl?.closest('dialog') ?? undefined}
      sideOffset={6}
      collisionPadding={8}
      class="surface popover-motion z-50 max-h-[min(18rem,var(--bits-combobox-content-available-height))] w-[var(--bits-combobox-anchor-width)] overflow-y-auto p-1 shadow-lg {portal
        ? ''
        : 'phone-landscape:w-[var(--bits-combobox-content-available-width)]'}"
    >
      <Combobox.Viewport
        class="phone-landscape:grid phone-landscape:auto-rows-max phone-landscape:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]"
      >
        {#each filtered as pokemon (pokemon)}
          <Combobox.Item
            value={pokemon}
            label={pokemon}
            class="option-row {effect ? 'py-1.5' : ''}"
          >
            {#if row}
              {@render row(pokemon)}
            {:else if kind === 'pokemon'}
              <SpeciesLabel {pokemon} spriteSize={32} />
            {:else}
              {const text = $derived(effect?.(pokemon))}
              <span class="flex min-w-0 items-center gap-2">
                {#if kind === 'item'}
                  <ItemIcon item={pokemon} size={20} />
                {:else if kind === 'move'}
                  <TypeMark type={getMoveType(pokemon)} size="md" />
                {/if}
                <span class="min-w-0">
                  <span class="block truncate">{pokemon}</span>
                  {#if text}
                    <span class="block text-tiny leading-tight opacity-80">
                      {text}
                    </span>
                  {/if}
                </span>
              </span>
            {/if}
          </Combobox.Item>
        {:else}
          <p class="p-3 text-sm text-base-content/70">{empty}</p>
        {/each}
      </Combobox.Viewport>
    </Combobox.Content>
  </Combobox.Portal>
</Combobox.Root>
