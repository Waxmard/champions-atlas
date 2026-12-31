<script lang="ts">
  import { tick } from 'svelte';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import Modal from '#lib/components/Modal.svelte';
  import SetEditorDialog from '#lib/components/SetEditorDialog.svelte';
  import SetEditorSheet from '#lib/components/SetEditorSheet.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { addCommonSet } from '#lib/add-in-game-set.js';
  import type { Member } from '#lib/catalog.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import {
    announceCurrentSetsChanged,
    currentSetOwnerMatches,
    removeCopy,
    type createCurrentSetRegistry,
  } from '#lib/current-set-registry.svelte.js';
  import {
    updateCurrentSet,
    type CurrentSet,
    type UnrecordedEntry,
  } from '#lib/current-sets.js';
  import { notify } from '#lib/notifications.js';

  let {
    pokemon,
    registry,
  }: {
    pokemon: UnrecordedEntry[];
    registry: ReturnType<typeof createCurrentSetRegistry>;
  } = $props();
  let open = $state(false);
  let message = $state('');
  let added = $state.raw<CurrentSet | null>(null);
  let list = $state<HTMLUListElement>();
  let editorRef = $state<{
    focusInitialSection: () => void;
    dismiss: () => Promise<void>;
  }>();

  function report(error: unknown) {
    message = error instanceof Error ? error.message : String(error);
  }

  function add({ name, form }: UnrecordedEntry) {
    message = '';
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      return;
    }
    try {
      added = addCommonSet(name, { form });
    } catch (error) {
      report(error);
    }
  }

  function save(next: Member): boolean {
    if (!added) return false;
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      return false;
    }
    try {
      updateCurrentSet(localStorage, added.id, next);
      announceCurrentSetsChanged();
      message = '';
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }

  function finish() {
    added = null;
    if (!pokemon.length && !message) open = false;
  }

  async function restoreFocus() {
    await tick();
    const target = open ? list : document.getElementById('matching-teams');
    target?.focus({ preventScroll: true });
  }

  function cancel() {
    if (!added) return;
    try {
      removeCopy(added.id);
      notify('Discarded the new in-game set.');
    } catch (error) {
      report(error);
    }
    finish();
  }
</script>

{#if registry.error && !open}
  <p role="alert" class="mt-2 text-sm text-error-content">{registry.error}</p>
{/if}
{#if pokemon.length}
  <Button
    class="-ms-2 mt-1 min-h-11 px-2"
    aria-haspopup="dialog"
    onclick={() => (open = true)}
  >
    {pokemon.length === 1
      ? '1 Pokémon without an in-game set'
      : `${pokemon.length} Pokémon without in-game sets`}
    <ChevronRight class="size-4" aria-hidden="true" />
  </Button>
{/if}

{#if open}
  <Modal
    title="Without in-game sets"
    closeLabel="Close"
    onclose={() => {
      open = false;
      message = '';
    }}
  >
    {#if message || registry.error}
      <p role="alert" class="mb-2 text-sm text-error-content">
        {message || registry.error}
      </p>
    {/if}
    <ul
      bind:this={list}
      tabindex="-1"
      class="divide-y divide-base-300 outline-none"
    >
      {#each pokemon as entry (entry.id)}
        {const { name, teams } = $derived(entry)}
        <li class="flex min-h-11 items-center gap-3 py-1">
          <div class="min-w-0 flex-1 font-semibold">
            <SpeciesLabel pokemon={name} spriteSize={32} textClass="truncate" />
          </div>
          <span class="provenance shrink-0">
            {teams === 1 ? '1 team' : `${teams} teams`}
          </span>
          <Button
            class="shrink-0"
            aria-label={`Add an in-game set for ${name}`}
            onclick={() => add(entry)}
          >
            <Plus class="size-4" aria-hidden="true" />Add
          </Button>
        </li>
      {/each}
    </ul>
  </Modal>
{/if}

{#if added}
  {const current = $derived(added)}
  <SetEditorDialog
    label={`Edit in-game ${current.member.pokemon} set`}
    ondismiss={() => editorRef?.dismiss()}
    onopen={() => editorRef?.focusInitialSection()}
    onclosed={restoreFocus}
  >
    <SetEditorSheet
      bind:this={editorRef}
      member={current.member}
      teams={catalogState.catalog.teams}
      currentRegulation={catalogState.catalog.currentRegulation}
      initialField="item"
      onchange={save}
      onclose={finish}
      oncancel={cancel}
      onpendingchange={() => {}}
    />
  </SetEditorDialog>
{/if}
