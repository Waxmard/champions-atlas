<script lang="ts">
  import { resolve } from '$app/paths';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import MemberCard from '#lib/components/MemberCard.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import RemovableChip from '#lib/components/RemovableChip.svelte';
  import SpeciesLabel from '#lib/components/SpeciesLabel.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { browsePokemon, pokemonId } from '#lib/catalog.js';
  import { copyCount, maxCopies, setCopyCount } from '#lib/copy-counts.js';
  import {
    createCurrentSetRegistry,
    currentSetOwnerMatches,
  } from '#lib/current-set-registry.svelte.js';
  import {
    currentSetsChangedEvent,
    removeCurrentSet,
    type CurrentSet,
  } from '#lib/current-sets.js';
  import { notify } from '#lib/notifications.js';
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
            aria-label={`More ${group.name} copies`}
            disabled={owned >= maxCopies}
            onclick={() => changeCount(group, owned + 1)}
          >
            <Plus class="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div
        class="grid min-w-0 [grid-template-columns:repeat(auto-fit,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
      >
        {#each group.copies as copy, index (copy.id)}
          <MemberCard member={copy.member}>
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
