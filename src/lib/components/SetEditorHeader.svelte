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
  class="max-h-[30dvh] shrink-0 overflow-y-auto overscroll-contain border-b border-base-300 px-5 py-3 sm:px-6 sm:pt-4 phone-landscape:flex phone-landscape:max-h-none phone-landscape:flex-col phone-landscape:border-r phone-landscape:border-b-0 phone-landscape:p-1.5"
>
  <h2
    bind:this={heading}
    class="font-display text-lg leading-tight font-semibold tracking-tight wrap-anywhere sm:text-heading phone-landscape:sr-only"
    tabindex="-1"
    data-editor-section={section}
  >
    <SpeciesLabel {pokemon} spriteSize={28} />
    <span class="sr-only">
      {SECTIONS.find(({ id }) => id === view)?.title}
    </span>
  </h2>
  <nav
    aria-label="Set sections"
    class="mt-2 flex gap-1 phone-landscape:mt-0 phone-landscape:flex-1 phone-landscape:flex-col"
  >
    {#each SECTIONS.filter(({ id }) => !lockPokemon || id !== 'pokemon') as { id, label } (id)}
      <button
        type="button"
        class="nav-pill flex-1 px-1 transition-[scale] duration-150 active:scale-95 {view ===
        id
          ? 'bg-info text-info-content'
          : 'text-muted hover:bg-base-200 hover:text-base-content focus-visible:bg-base-200'}"
        aria-current={view === id ? 'page' : undefined}
        {onpointerdown}
        onclick={() => onswitch(id)}
      >
        {label}
      </button>
    {/each}
  </nav>
</header>
