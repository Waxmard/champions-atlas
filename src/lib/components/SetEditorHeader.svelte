<script lang="ts" module>
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  export type EditorView = 'pokemon' | 'details' | 'moves' | 'spread';
  const SECTIONS: { id: EditorView; label: string; title: string }[] = [
    { id: 'pokemon', label: 'Pokémon', title: 'Pokémon' },
    { id: 'details', label: 'Details', title: 'Item and ability' },
    { id: 'spread', label: 'EVs', title: 'EV spread' },
    { id: 'moves', label: 'Moves', title: 'Moves' },
  ];
  export function getInitialView(field: EditableSetField): EditorView {
    if (field === 'set' || field === 'pokemon') return 'pokemon';
    if (field === 'item' || field === 'ability') return 'details';
    if (field === 'nature') return 'spread';
    return field;
  }
</script>

<script lang="ts">
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';

  let {
    heading = $bindable(),
    view,
    section,
    pokemon,
    onswitch,
    lockPokemon = false,
    onpointerdown,
  }: {
    heading?: HTMLElement;
    view: EditorView;
    lockPokemon?: boolean;
    section: string;
    pokemon: string;
    onswitch: (view: EditorView) => void;
    onpointerdown: (event: PointerEvent) => void;
  } = $props();
</script>

<header
  class="max-h-[30dvh] shrink-0 overflow-y-auto overscroll-contain border-b border-base-300 px-5 pt-4 pb-3 sm:px-6 sm:pt-5 phone-landscape:flex phone-landscape:max-h-none phone-landscape:flex-col phone-landscape:border-r phone-landscape:border-b-0 phone-landscape:p-1.5"
>
  <div
    class="flex flex-wrap items-center justify-between gap-3 phone-landscape:sr-only"
  >
    <h2
      bind:this={heading}
      class="min-w-[min(6rem,100%)] flex-1 font-display text-lg leading-tight font-semibold tracking-tight wrap-anywhere sm:text-heading"
      tabindex="-1"
      data-editor-section={section}
    >
      {SECTIONS.find(({ id }) => id === view)?.title}
    </h2>
    <div
      class="ms-auto flex max-w-full min-w-0 items-center gap-1.5 rounded-selector border border-base-300 px-2.5 py-1 text-xs text-base-content/70"
    >
      <SpeciesLabel
        {pokemon}
        spriteSize={20}
        textClass="max-w-[120px] truncate text-xs font-medium"
      />
    </div>
  </div>
  <nav
    aria-label="Set sections"
    class="mt-2.5 flex flex-wrap gap-1 phone-landscape:mt-0 phone-landscape:flex-1 phone-landscape:flex-col phone-landscape:flex-nowrap"
  >
    {#each SECTIONS.filter(({ id }) => !lockPokemon || id !== 'pokemon') as { id, label } (id)}
      <Button
        variant={view === id ? 'primary' : 'quiet'}
        size="dense"
        class="max-md:h-9 max-md:min-h-9 phone-landscape:flex-1"
        aria-current={view === id ? 'page' : undefined}
        {onpointerdown}
        onclick={() => onswitch(id)}
      >
        {label}
      </Button>
    {/each}
  </nav>
</header>
