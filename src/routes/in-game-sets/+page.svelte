<script lang="ts">
  import { resolve } from '$app/paths';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import MemberCard, {
    type EditableSetField,
  } from '#lib/components/MemberCard.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import RemovableChip from '#lib/components/RemovableChip.svelte';
  import SetEditorDialog from '#lib/components/SetEditorDialog.svelte';
  import SetEditorSheet from '#lib/components/SetEditorSheet.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import type { Member } from '#lib/catalog.js';
  import { browsePokemon } from '#lib/pokemon-names.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import {
    announceCurrentSetsChanged,
    createCurrentSetRegistry,
    currentSetOwnerMatches,
    removeCopy,
  } from '#lib/current-set-registry.svelte.js';
  import {
    addCurrentSet,
    bondGreninja,
    canAddCopy,
    inGameId,
    updateCurrentSet,
    type CurrentSet,
  } from '#lib/current-sets.js';
  import { notify } from '#lib/notifications.js';
  import { updateSetText } from '#lib/paste.js';
  import { isRosterLegal, notifiablePokemon } from '#lib/rosters.js';
  import { commonSet } from '#lib/swap-suggestions.js';

  interface Group {
    id: string;
    name: string;
    copies: CurrentSet[];
  }

  const idOf = (name: string) => inGameId({ pokemon: name, ability: null });
  const bondId = idOf(bondGreninja);

  const registry = createCurrentSetRegistry();
  let message = $state('');
  let picked = $state<string[]>([]);

  const groups = $derived.by(() => {
    const byId: Record<string, Group> = {};
    for (const entry of registry.sets ?? []) {
      const id = inGameId(entry.member);
      byId[id] ??= {
        id,
        name:
          id === bondId ? bondGreninja : browsePokemon(entry.member.pokemon),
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
    member: Member;
  } | null>(null);
  let fresh = $state<string | null>(null);
  let editorRef = $state<{
    focusInitialSection: () => void;
    flush: () => Promise<boolean>;
    dismiss: () => Promise<void>;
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
  const addable = $derived(
    notifiablePokemon(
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

  function remove(group: Group, copy: CurrentSet): void {
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      return;
    }
    if (!window.confirm(`Remove this in-game ${group.name} set?`)) return;
    try {
      removeCopy(copy.id);
      notify(`Removed the in-game ${group.name} set on this device.`);
      message = '';
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
  }

  function openEditor(copy: CurrentSet, field: EditableSetField) {
    editing = {
      id: copy.id,
      field: field === 'pokemon' || field === 'set' ? 'item' : field,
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
      return;
    }
    const { teams, currentRegulation } = catalogState.catalog;
    const id = idOf(name);
    const keep = (member: Member) => inGameId(member) === id;
    const base = commonSet(name, teams, currentRegulation, keep) ??
      commonSet(name, catalogState.all.teams, currentRegulation, keep) ??
      fallback ?? {
        pokemon: name,
        item: null,
        ability: null,
        nature: null,
        spread: null,
        moves: [],
      };
    const seed: Member = { ...base, item: null };
    if (base.set) seed.set = updateSetText(base, seed);
    try {
      const entry = addCurrentSet(localStorage, seed);
      announceCurrentSetsChanged();
      message = '';
      fresh = entry.id;
      if (picked.length && !picked.includes(id)) picked = [...picked, id];
      openEditor(entry, 'item');
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
  }

  function choosePokemon(name: string): void {
    const id = idOf(name);
    if (groups.some((group) => group.id === id)) picked = [...picked, id];
    else addSet(name);
  }

  async function flip(delta: number): Promise<void> {
    const view = editorRef?.view();
    if (!(await editorRef?.flush())) return;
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
      removeCopy(fresh);
      notify('Discarded the new in-game set.');
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    closeEditor();
  }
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
      closest copy. Add another copy with +.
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

  <div class="mt-4">
    <PokemonPicker
      options={[...options, ...addable]}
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
    <p class="sr-only" aria-live="polite">
      Showing {visible.length} of {groups.length} Pokémon
    </p>
    {#if chosen.length}
      <ul class="mt-2 flex flex-wrap items-center gap-2">
        {#each chosen as group (group.id)}
          <li class="max-w-full min-w-0">
            <RemovableChip
              label={group.name}
              onremove={() => (picked = picked.filter((id) => id !== group.id))}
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

  {#if registry.sets?.length === 0}
    <p class="mt-6 text-body">
      No in-game sets recorded yet. Add a Pokémon above, or record them from a
      <a class="link" href={resolve('saved')}>Saved team</a>.
    </p>
  {/if}

  {#each visible as group (group.id)}
    <section aria-label={`${group.name} in-game sets`} class="mt-8">
      <div
        class="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-base-300 pb-2"
      >
        <h2 class="text-lg leading-tight font-extrabold">
          <SpeciesLabel pokemon={group.name} />
        </h2>
        <div class="flex items-center gap-1">
          <Button
            variant="quiet"
            size="icon-compact"
            aria-label={`Add a ${group.name} copy`}
            disabled={!canAddCopy(registry.sets ?? [], group.copies[0].member)}
            onclick={() =>
              addSet(
                group.name,
                structuredClone($state.snapshot(group.copies[0].member))
              )}
          >
            <Plus class="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div
        class="grid min-w-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
      >
        {#each group.copies as copy, index (copy.id)}
          <MemberCard
            member={copy.member}
            onedit={(field) => openEditor(copy, field)}
          >
            {#snippet actions()}
              <Button
                variant="danger-quiet"
                class="col-start-3 h-9 w-full min-w-0 justify-end p-0 px-1 max-md:h-10 max-md:min-h-10"
                aria-label={`Remove in-game ${group.name} set${group.copies.length > 1 ? ` ${index + 1}` : ''}`}
                onclick={() => remove(group, copy)}
              >
                <Trash2 class="size-4" aria-hidden="true" />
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
  <SetEditorDialog
    label={`Edit in-game ${current.member.pokemon} set`}
    ondismiss={() => editorRef?.dismiss()}
    onopen={() => editorRef?.focusInitialSection()}
  >
    {#if siblings.length > 1 || fresh === current.id}
      <div
        class="flex shrink-0 items-center gap-2 border-b border-base-300 px-5 py-2 sm:px-6 phone-landscape:py-0.5"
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
        {#if fresh === current.id}
          <Button variant="danger-quiet" class="ms-auto" onclick={discard}>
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
        lockPokemon
        onchange={(next) => saveCopy(current.id, next)}
        onclose={closeEditor}
        onpendingchange={() => {}}
      />
    {/key}
  </SetEditorDialog>
{/if}
