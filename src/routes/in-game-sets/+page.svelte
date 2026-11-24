<script lang="ts">
  import { resolve } from '$app/paths';
  import { tick } from 'svelte';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import MemberCard, {
    type EditableSetField,
  } from '#lib/components/MemberCard.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import RemovableChip from '#lib/components/RemovableChip.svelte';
  import SetEditorSheet from '#lib/components/SetEditorSheet.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { browsePokemon, pokemonId, type Member } from '#lib/catalog.js';
  import { catalogState, ladderFor } from '#lib/catalog-runtime.svelte.js';
  import { copyCount, maxCopies, setCopyCount } from '#lib/copy-counts.js';
  import {
    createCurrentSetRegistry,
    currentSetOwnerMatches,
  } from '#lib/current-set-registry.svelte.js';
  import {
    addCurrentSet,
    currentSetsChangedEvent,
    removeCurrentSet,
    updateCurrentSet,
    type CurrentSet,
  } from '#lib/current-sets.js';
  import { lockBodyScroll } from '#lib/dialog-scroll-lock.js';
  import { dialogOut } from '#lib/motion.js';
  import { notify } from '#lib/notifications.js';
  import { commonSet } from '#lib/swap-suggestions.js';
  import { pushNow, syncCopyCounts } from '#lib/sync.svelte.js';

  interface Group {
    id: string;
    name: string;
    copies: CurrentSet[];
  }

  const registry = createCurrentSetRegistry();
  let message = $state('');
  let picked = $state<string[]>([]);

  const groups = $derived.by(() => {
    const byId: Record<string, Group> = {};
    for (const entry of registry.sets ?? []) {
      const id = pokemonId(entry.member.pokemon);
      byId[id] ??= {
        id,
        name: browsePokemon(entry.member.pokemon),
        copies: [],
      };
      byId[id].copies.push(entry);
    }
    const list = Object.values(byId);
    for (const group of list)
      group.copies.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return list.sort((a, b) => a.name.localeCompare(b.name));
  });
  let editing = $state<{
    id: string;
    field: EditableSetField;
    move: number;
    member: Member;
  } | null>(null);
  let fresh = $state<{
    id: string;
    group: string;
    count: number | null;
  } | null>(null);
  let editorRef = $state<{
    focusInitialSection: () => void;
    flush: () => boolean;
    requestClose: () => boolean;
    view: () => 'pokemon' | 'details' | 'moves' | 'spread';
  }>();
  const siblings = $derived(
    groups.find((group) => group.copies.some(({ id }) => id === editing?.id))
      ?.copies ?? []
  );
  const position = $derived(siblings.findIndex(({ id }) => id === editing?.id));
  const chosen = $derived(groups.filter((group) => picked.includes(group.id)));
  const visible = $derived(chosen.length ? chosen : groups);
  const options = $derived(
    groups.filter((group) => !picked.includes(group.id)).map(({ name }) => name)
  );

  function changeCount(group: Group, next: number): void {
    try {
      setCopyCount(localStorage, group.id, next);
      window.dispatchEvent(new Event(currentSetsChangedEvent));
      void syncCopyCounts();
      message = '';
    } catch {
      message = 'Copies owned could not be saved on this device.';
    }
  }

  function remove(group: Group, copy: CurrentSet): void {
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      return;
    }
    if (
      !window.confirm(
        `Remove this in-game ${group.name} set? This doesn’t change anything in Pokémon Champions.`
      )
    )
      return;
    try {
      removeCurrentSet(localStorage, copy.id);
      void pushNow();
      window.dispatchEvent(new Event(currentSetsChangedEvent));
      notify(`Removed the in-game ${group.name} set on this device.`);
      message = '';
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
  }

  function openEditor(copy: CurrentSet, field: EditableSetField, move = 0) {
    editing = {
      id: copy.id,
      field: field === 'pokemon' || field === 'set' ? 'item' : field,
      move,
      member: structuredClone($state.snapshot(copy.member)),
    };
  }

  function saveCopy(id: string, next: Member): boolean {
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      return false;
    }
    try {
      updateCurrentSet(localStorage, id, next);
      void pushNow();
      window.dispatchEvent(new Event(currentSetsChangedEvent));
      message = '';
      if (fresh?.id === id) fresh = null;
      return true;
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  function addCopy(group: Group): void {
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      return;
    }
    const { teams, currentRegulation } = catalogState.catalog;
    const seed =
      commonSet(
        group.name,
        teams,
        currentRegulation,
        ladderFor(currentRegulation)
      ) ??
      commonSet(group.name, catalogState.all.teams, currentRegulation) ??
      structuredClone($state.snapshot(group.copies[0].member));
    try {
      const entry = addCurrentSet(localStorage, seed);
      const before = copyCount(registry.counts, group.id);
      const raised = group.copies.length + 1 > before;
      if (raised) {
        setCopyCount(localStorage, group.id, group.copies.length + 1);
        void syncCopyCounts();
      }
      void pushNow();
      window.dispatchEvent(new Event(currentSetsChangedEvent));
      message = '';
      fresh = { id: entry.id, group: group.id, count: raised ? before : null };
      openEditor(entry, 'item');
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
  }

  function flip(delta: number): void {
    const view = editorRef?.view();
    if (!editorRef?.flush()) return;
    const target = siblings[position + delta];
    if (!target) return;
    openEditor(target, view === 'moves' || view === 'spread' ? view : 'item');
  }

  function closeEditor(): void {
    editing = null;
    fresh = null;
  }

  function discard(): void {
    if (!fresh) return;
    try {
      removeCurrentSet(localStorage, fresh.id);
      if (fresh.count !== null) {
        setCopyCount(localStorage, fresh.group, fresh.count);
        void syncCopyCounts();
      }
      void pushNow();
      window.dispatchEvent(new Event(currentSetsChangedEvent));
      notify('Discarded the new in-game set.');
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    closeEditor();
  }

  function openSetDialog(node: HTMLDialogElement) {
    const restoreScroll = lockBodyScroll();
    node.showModal();
    void tick().then(() => editorRef?.focusInitialSection());
    return { destroy: () => (node.open && node.close(), restoreScroll()) };
  }
  const handleDialogCancel = (e: Event) => (
    e.preventDefault(),
    (editorRef?.requestClose() ?? true) && closeEditor()
  );
</script>

<svelte:head><title>In-game sets — Champion's Atlas</title></svelte:head>
<main id="main" class="app-container py-8 sm:py-12">
  <header class="border-b pb-4">
    <h1
      class="font-display text-title leading-tight font-bold tracking-tight wrap-break-word sm:text-4xl"
    >
      In-game sets
    </h1>
    <p
      class="mt-1.5 max-w-[58ch] text-body leading-relaxed text-base-content/70"
    >
      Sets recorded from your Pokémon Champions box. VP estimates use the
      closest copy. Copies owned is how many of a Pokémon you keep; recording
      offers another copy until that many are recorded.
    </p>
  </header>

  {#if message || registry.error}
    <p
      role="alert"
      class="mt-4 text-body"
      style="color: var(--color-error-content)"
    >
      {message || registry.error}
    </p>
  {/if}

  {#if groups.length > 1}
    <div class="mt-4">
      <PokemonPicker
        {options}
        onselect={(pokemon) => (picked = [...picked, pokemonId(pokemon)])}
        label="Find a recorded Pokémon"
      />
      <p class="sr-only" aria-live="polite">
        Showing {visible.length} of {groups.length} Pokémon
      </p>
      {#if chosen.length}
        <ul class="mt-2 flex flex-wrap items-center gap-2">
          {#each chosen as group (group.id)}
            <li class="max-w-full min-w-0">
              <RemovableChip
                label={group.name}
                onremove={() =>
                  (picked = picked.filter((id) => id !== group.id))}
              >
                <SpeciesLabel
                  pokemon={group.name}
                  spriteSize={24}
                  textClass="truncate"
                />
              </RemovableChip>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  {#if registry.sets?.length === 0}
    <p class="mt-6 text-body">
      No in-game sets recorded yet. Record them from a
      <a class="link" href={resolve('saved')}>Saved team</a>.
    </p>
  {/if}

  {#each visible as group (group.id)}
    {@const owned = Math.max(
      copyCount(registry.counts, group.id),
      group.copies.length
    )}
    <section aria-label={`${group.name} in-game sets`} class="mt-8">
      <div
        class="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-base-300 pb-2"
      >
        <h2 class="text-lg leading-tight font-extrabold">
          <SpeciesLabel pokemon={group.name} />
        </h2>
        <div class="flex items-center gap-1">
          <span class="term mr-1">Copies owned</span>
          <Button
            variant="quiet"
            size="icon-compact"
            aria-label={`Fewer ${group.name} copies`}
            disabled={owned <= group.copies.length}
            onclick={() => changeCount(group, owned - 1)}
          >
            <Minus class="size-4" aria-hidden="true" />
          </Button>
          <output class="min-w-6 text-center font-semibold tabular-nums"
            >{owned}</output
          >
          <Button
            variant="quiet"
            size="icon-compact"
            aria-label={`Add a ${group.name} copy`}
            disabled={group.copies.length >= maxCopies}
            onclick={() => addCopy(group)}
          >
            <Plus class="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div
        class="grid min-w-0 [grid-template-columns:repeat(auto-fit,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
      >
        {#each group.copies as copy, index (copy.id)}
          <MemberCard
            member={copy.member}
            onedit={(field, move) => openEditor(copy, field, move)}
          >
            {#snippet actions()}
              <Button
                variant="quiet"
                size="icon-compact"
                class="size-7 p-0 max-md:size-7"
                aria-label={`Remove in-game ${group.name} set${group.copies.length > 1 ? ` ${index + 1}` : ''}`}
                onclick={() => remove(group, copy)}
              >
                <Trash2 class="size-3.5" aria-hidden="true" />
              </Button>
            {/snippet}
          </MemberCard>
        {/each}
      </div>
    </section>
  {/each}
</main>

{#if editing}
  {@const current = editing}
  <dialog
    use:openSetDialog
    out:dialogOut
    oncancel={handleDialogCancel}
    aria-label={`Edit in-game ${current.member.pokemon} set`}
    class="dialog-motion fixed inset-0 z-50 m-auto flex h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-h-[46rem] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 p-0 text-base-content shadow-xl phone-landscape:w-[calc(100%-2rem-env(safe-area-inset-left)-env(safe-area-inset-right))] phone-landscape:max-w-4xl"
  >
    {#if siblings.length > 1 || fresh?.id === current.id}
      <div
        class="flex shrink-0 items-center gap-2 border-b border-base-300 px-5 py-2 sm:px-6"
      >
        {#if siblings.length > 1}
          <nav aria-label="Recorded sets" class="flex items-center gap-1">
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
        {#if fresh?.id === current.id}
          <Button variant="quiet" class="ms-auto" onclick={discard}>
            Discard new set
          </Button>
        {/if}
      </div>
    {/if}
    {#key current.id}
      <SetEditorSheet
        bind:this={editorRef}
        member={current.member}
        teams={catalogState.catalog.teams}
        currentRegulation={catalogState.catalog.currentRegulation}
        initialField={current.field}
        initialMoveSlot={current.move}
        lockPokemon
        onchange={(next) => saveCopy(current.id, next)}
        onclose={closeEditor}
        onpendingchange={() => {}}
      />
    {/key}
  </dialog>
{/if}
