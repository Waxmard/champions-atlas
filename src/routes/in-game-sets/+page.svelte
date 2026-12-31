<script lang="ts">
  import { resolve } from '$app/paths';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SetEditorDialog from '#lib/components/SetEditorDialog.svelte';
  import SetEditorSheet from '#lib/components/SetEditorSheet.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import type { Member } from '#lib/catalog.js';
  import { addCommonSet } from '#lib/add-in-game-set.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import {
    announceCurrentSetsChanged,
    createCurrentSetRegistry,
    currentSetOwnerMatches,
    removeCopy,
  } from '#lib/current-set-registry.svelte.js';
  import {
    bondGreninja,
    canAddCopy,
    inGameId,
    inGameName,
    updateCurrentSet,
    type CurrentSet,
  } from '#lib/current-sets.js';
  import { notify } from '#lib/notifications.js';
  import { isRosterLegal, pickablePokemon } from '#lib/rosters.js';
  import { getPokemonTypes, typeBand } from '#lib/types.js';

  interface Group {
    id: string;
    name: string;
    copies: CurrentSet[];
  }

  const idOf = (name: string) => inGameId({ pokemon: name, ability: null });

  const registry = createCurrentSetRegistry();
  let message = $state('');

  const groups = $derived.by(() => {
    const byId: Record<string, Group> = {};
    for (const entry of registry.sets ?? []) {
      const id = inGameId(entry.member);
      byId[id] ??= {
        id,
        name: inGameName(entry.member),
        copies: [],
      };
      byId[id].copies.push(entry);
    }
    const list = Object.values(byId);
    for (const group of list)
      group.copies.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return list;
  });
  let editing = $state<{
    id: string;
    field: EditableSetField;
    member: Member;
    added: boolean;
  } | null>(null);
  let fresh = $state<string | null>(null);
  let editorRef = $state<{
    focusInitialSection: () => void;
    flush: () => Promise<boolean>;
    dismiss: () => Promise<void>;
    view: () => 'details' | 'moves' | 'spread';
  }>();
  const group = $derived(
    groups.find(({ copies }) => copies.some(({ id }) => id === editing?.id))
  );
  const siblings = $derived(group?.copies ?? []);
  const position = $derived(siblings.findIndex(({ id }) => id === editing?.id));
  const addable = $derived(
    pickablePokemon(
      catalogState.all.teams,
      catalogState.catalog.currentRegulation
    )
      .flatMap((name) =>
        name === 'Greninja' &&
        isRosterLegal(bondGreninja, catalogState.catalog.currentRegulation)
          ? [name, bondGreninja]
          : [name]
      )
      .filter((name) => !groups.some((group) => group.id === idOf(name)))
  );

  function removeSet(): void {
    if (!editing || !group) return;
    const { id } = editing;
    const { name } = group;
    const isNew = fresh === id;
    const neighbor = siblings[position + 1] ?? siblings[position - 1];
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      closeEditor();
      return;
    }
    if (!isNew && !window.confirm(`Remove this in-game ${name} set?`)) return;
    try {
      removeCopy(id);
      message = '';
      notify(
        isNew
          ? 'Discarded the new in-game set.'
          : `Removed the in-game ${name} set on this device.`
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
      closeEditor();
      return;
    }
    fresh = null;
    if (neighbor) openEditor(neighbor, 'item');
    else closeEditor();
  }

  function openEditor(
    copy: CurrentSet,
    field: EditableSetField,
    added = false
  ) {
    editing = {
      id: copy.id,
      field,
      member: structuredClone($state.snapshot(copy.member)),
      added,
    };
  }

  function saveCopy(id: string, next: Member): boolean {
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      return false;
    }
    try {
      updateCurrentSet(localStorage, id, next);
      announceCurrentSetsChanged();
      message = '';
      if (fresh === id) fresh = null;
      return true;
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  function addSet(name: string, fallback?: Member): void {
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      closeEditor();
      return;
    }
    try {
      const entry = addCommonSet(name, { fallback });
      message = '';
      fresh = entry.id;
      openEditor(entry, 'item', true);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
      closeEditor();
    }
  }

  async function addCopy(): Promise<void> {
    if (!(await editorRef?.flush()) || !group) return;
    addSet(
      group.name,
      structuredClone($state.snapshot(group.copies[0].member))
    );
  }

  function choosePokemon(name: string): void {
    const id = idOf(name);
    const recorded = groups.find((entry) => entry.id === id);
    if (recorded) openEditor(recorded.copies[0], 'item');
    else addSet(name);
  }

  async function flip(delta: number): Promise<void> {
    const view = editorRef?.view();
    if (!(await editorRef?.flush())) return;
    const target = siblings[position + delta];
    if (!target) return;
    openEditor(
      target,
      view === 'moves' || view === 'spread' ? view : 'item',
      target.id === fresh
    );
  }

  function cancelEditor(): void {
    if (editing?.added) {
      if (!currentSetOwnerMatches()) registry.refresh();
      else
        try {
          removeCopy(editing.id);
          message = '';
          notify('Discarded the new in-game set.');
        } catch (error) {
          message = error instanceof Error ? error.message : String(error);
        }
    }
    closeEditor();
  }

  function closeEditor(): void {
    editing = null;
    fresh = null;
  }
</script>

<svelte:head><title>In-game sets — Champion's Atlas</title></svelte:head>
<main id="main" class="app-container pt-2 pb-6 sm:pb-10">
  <PageHeader title="In-game sets" />
  <p class="provenance">VP estimates use the closest copy.</p>

  {#if message || registry.error}
    <p
      role="alert"
      class="mt-3 text-body"
      style="color: var(--color-error-content)"
    >
      {message || registry.error}
    </p>
  {/if}

  <div class="mt-3">
    <PokemonPicker
      options={[...groups.map(({ name }) => name), ...addable]}
      onselect={choosePokemon}
      label="Find a recorded Pokémon or add one"
      placeholder="Find or add a Pokémon…"
    >
      {#snippet row(pokemon)}
        <SpeciesLabel {pokemon} spriteSize={32} />
        {#if addable.includes(pokemon)}
          <span
            class="ms-auto flex shrink-0 items-center gap-1 text-xs font-semibold"
          >
            <Plus class="size-3.5" aria-hidden="true" />Add
          </span>
        {/if}
      {/snippet}
    </PokemonPicker>
  </div>

  {#if registry.sets?.length === 0}
    <p class="mt-4 text-body">
      No in-game sets recorded yet. Add a Pokémon above, or make a
      <a class="link" href={resolve('saved')}>Saved team</a> current.
    </p>
  {/if}

  {#if groups.length}
    <ul
      role="list"
      aria-label="Recorded Pokémon"
      class="mt-4 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2"
    >
      {#each groups as entry (entry.id)}
        <li class="min-w-0">
          <button
            type="button"
            class="plate relative flex w-full cursor-pointer flex-col items-center gap-1 px-2 py-2 after:pointer-events-none after:absolute after:inset-0 after:rounded-box hover:after:bg-base-content/5 focus-visible:after:bg-base-content/10 active:after:bg-base-content/10"
            style:background={typeBand(getPokemonTypes(entry.name))}
            aria-label={`${entry.name}, ${entry.copies.length} in-game ${entry.copies.length === 1 ? 'set' : 'sets'}`}
            title={entry.name}
            onclick={() => openEditor(entry.copies[0], 'item')}
          >
            <span class="grid size-14 place-items-center">
              <PokemonSprite pokemon={entry.name} size={56} />
            </span>
            <span class="w-full truncate text-center text-detail font-semibold">
              {entry.name}
            </span>
            {#if entry.copies.length > 1}
              <span
                class="absolute top-1.5 right-1.5 rounded-full bg-base-content/8 px-1.5 text-tiny font-bold text-base-content/80"
              >
                ×{entry.copies.length}
              </span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</main>

{#if editing}
  {const current = $derived(editing)}
  <SetEditorDialog
    label={`Edit in-game ${current.member.pokemon} set`}
    ondismiss={() => editorRef?.dismiss()}
    onopen={() => editorRef?.focusInitialSection()}
  >
    {#if group}
      <div
        class="flex shrink-0 flex-wrap items-center gap-2 border-b border-base-300 px-5 py-2 sm:px-6 phone-landscape:py-0.5"
      >
        {#if siblings.length > 1}
          <nav aria-label="Recorded sets" class="flex items-center">
            <Button
              variant="quiet"
              size="icon-compact"
              aria-label="Previous set"
              disabled={position <= 0}
              onclick={() => flip(-1)}
            >
              <ChevronLeft class="size-4" aria-hidden="true" />
            </Button>
            <span class="provenance tabular-nums" aria-live="polite">
              Set {position + 1} of {siblings.length}
            </span>
            <Button
              variant="quiet"
              size="icon-compact"
              aria-label="Next set"
              disabled={position >= siblings.length - 1}
              onclick={() => flip(1)}
            >
              <ChevronRight class="size-4" aria-hidden="true" />
            </Button>
          </nav>
        {/if}
        <div class="ms-auto flex items-center gap-1">
          {#if fresh === current.id}
            <Button variant="danger-quiet" onclick={removeSet}>
              Discard new set
            </Button>
          {:else}
            <Button
              variant="quiet"
              class="gap-1 px-2"
              aria-label={`Add another ${group.name} set`}
              disabled={!canAddCopy(
                registry.sets ?? [],
                group.copies[0].member
              )}
              onclick={addCopy}
            >
              <Plus class="size-4" aria-hidden="true" />Add
            </Button>
            <Button
              variant="danger-quiet"
              class="px-2"
              aria-label={`Remove in-game ${group.name} set`}
              onclick={removeSet}
            >
              Remove
            </Button>
          {/if}
        </div>
      </div>
    {/if}
    {#key current.id}
      <SetEditorSheet
        bind:this={editorRef}
        member={current.member}
        teams={catalogState.catalog.teams}
        currentRegulation={catalogState.catalog.currentRegulation}
        initialField={current.field}
        onchange={(next) => saveCopy(current.id, next)}
        onclose={closeEditor}
        oncancel={cancelEditor}
        onpendingchange={() => {}}
      />
    {/key}
  </SetEditorDialog>
{/if}
