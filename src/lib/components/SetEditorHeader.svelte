<script lang="ts" module>
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  export type EditorView = 'details' | 'moves' | 'spread';
  const SECTIONS: { id: EditorView; label: string; title: string }[] = [
    { id: 'details', label: 'Details', title: 'Item and ability' },
    { id: 'spread', label: 'EVs', title: 'EV spread' },
    { id: 'moves', label: 'Moves', title: 'Moves' },
  ];
  export function getInitialView(field: EditableSetField): EditorView {
    if (field === 'moves' || field === 'spread') return field;
    return field === 'nature' ? 'spread' : 'details';
  }
</script>

<script lang="ts">
  import SectionNav from '#lib/components/SectionNav.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';

  let {
    heading = $bindable(),
    view,
    section,
    pokemon,
    onswitch,
    onpointerdown,
  }: {
    heading?: HTMLElement;
    view: EditorView;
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
  <SectionNav
    sections={SECTIONS}
    {view}
    {onswitch}
    {onpointerdown}
    class="mt-2 phone-landscape:mt-0 phone-landscape:flex-1 phone-landscape:flex-col"
  />
</header>
