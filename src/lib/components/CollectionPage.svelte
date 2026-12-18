<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { ResolvedPathname } from '$app/types';
  import { page } from '$app/state';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import Folder from '@lucide/svelte/icons/folder';
  import Save from '@lucide/svelte/icons/save';
  import Star from '@lucide/svelte/icons/star';
  import { battleFormats, type BattleFormat } from '#lib/battle-format.js';
  import { afterFrame } from '#lib/timers.js';
  import WithEvsToggle from '#lib/components/WithEvsToggle.svelte';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import PokemonFilters from '#lib/components/PokemonFilters.svelte';
  import RegulationFilter from '#lib/components/RegulationFilter.svelte';
  import SavedTeamEditor from '#lib/components/SavedTeamEditor.svelte';
  import WishlistList from '#lib/components/WishlistList.svelte';
  import WishlistTeamView from '#lib/components/WishlistTeamView.svelte';
  import SortMenu from '#lib/components/SortMenu.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { matchesTeam, type MemberFilter } from '#lib/catalog.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import {
    announceCurrentSetsChanged,
    autoRecordTeam,
    createCurrentSetRegistry,
    currentSetOwnerMatches,
  } from '#lib/current-set-registry.svelte.js';
  import {
    prepareCurrentSets,
    readCurrentSets,
    saveCurrentSets,
    unrecordedMembers,
  } from '#lib/current-sets.js';
  import { storedFilters, storeFilters } from '#lib/list-filters.js';
  import { hasCompleteEvs } from '#lib/paste.js';
  import { notify } from '#lib/notifications.js';
  import { pushNow, sync } from '#lib/sync.svelte.js';
  import {
    currentFirst,
    displaySavedTeam,
    resolveCatalogTeam,
    savedFormat,
    savedTeamHeading,
    sortByWinRate,
  } from '#lib/team-collections.js';
  import { teamStore } from '#lib/team-db.js';
  import { SavedTeamError, type TeamStore } from '#lib/team-store.js';
  import {
    savedFavoritesKey,
    savedSortKey,
    wishlistEvsKey,
    wishlistSortKey,
    type SavedTeam,
  } from '#lib/workbench.js';
  import { sortByVpCost, vpSortLabel } from '#lib/vp-cost.js';
  import {
    matchesRegulation,
    readWishlistRegulations,
    regulationChips,
    writeWishlistRegulations,
  } from '#lib/regulation-filter.js';

  let {
    collection,
    orderTeams,
    reorderTeams,
    useTeam,
    removeTeam,
    empty,
    emptyTitle,
    tagline,
    addAction,
    setFavorite,
    setCurrent,
    busy = false,
    ready = $bindable(false),
    loaded = $bindable(false),
    storageError = $bindable(''),
    errorMessage = $bindable(''),
    inlineError = $bindable(false),
    importForm,
    shareRecovery,
  }: {
    collection: 'wishlist' | 'saved';
    orderTeams: (
      teams: readonly SavedTeam[],
      format: BattleFormat
    ) => SavedTeam[];
    reorderTeams: (
      store: TeamStore,
      orderedIds: string[],
      expectedIds: string[],
      format: BattleFormat
    ) => Promise<readonly SavedTeam[] | null>;
    useTeam?: (store: TeamStore, id: string) => Promise<SavedTeam>;
    removeTeam: (store: TeamStore, id: string) => Promise<readonly SavedTeam[]>;
    empty: string;
    emptyTitle: string;
    tagline: string;
    addAction?: Snippet<[string]>;
    busy?: boolean;
    setFavorite?: (
      store: TeamStore,
      id: string,
      favorite: boolean
    ) => Promise<SavedTeam>;
    setCurrent?: (
      store: TeamStore,
      id: string,
      current: boolean
    ) => Promise<readonly SavedTeam[]>;
    ready?: boolean;
    loaded?: boolean;
    storageError?: string;
    errorMessage?: string;
    inlineError?: boolean;
    importForm?: Snippet;
    shareRecovery?: Snippet;
  } = $props();

  let entries = $state<SavedTeam[]>([]);
  let otherFormat = $state<BattleFormat | null>(null);
  let filters = $state<MemberFilter[]>([]);
  let favoritesOnly = $state(false);
  let withEvsOnly = $state(false);
  let regulations = $state.raw<string[]>([]);
  type Sort = 'manual' | 'record' | 'vp';
  let sort = $state<Sort>('manual');
  const sortKey = $derived(
    collection === 'saved' ? savedSortKey : wishlistSortKey
  );
  const currentSets = createCurrentSetRegistry();
  const sortOptions = $derived(
    (
      [
        ['manual', 'Manual order'],
        ['record', 'Win rate'],
        ['vp', vpSortLabel(!!currentSets.sets?.length, sort === 'vp')],
      ] as const
    ).filter(([key]) => key !== 'record' || collection === 'saved')
  );
  const parseSort = (value: string | null): Sort =>
    value === 'vp' || (value === 'record' && collection === 'saved')
      ? value
      : 'manual';
  const filtered = $derived(
    filters.length > 0 || favoritesOnly || withEvsOnly || regulations.length > 0
  );
  const toggles = $derived([
    ...regulationChips(regulations, setRegulations),
    ...(withEvsOnly
      ? [{ label: 'With EVs only', onremove: () => setWithEvsOnly(false) }]
      : []),
  ]);
  const pickerTeams = $derived(entries.map(displaySavedTeam));
  const visibleEntries = $derived.by(() => {
    const matching = entries.filter(
      (entry) =>
        matchesTeam(entry, filters) &&
        matchesRegulation(entry.original.regulation, regulations) &&
        (!favoritesOnly || entry.favorite || entry.current) &&
        (!withEvsOnly || hasCompleteEvs(entry))
    );
    return currentFirst(
      sort === 'record'
        ? sortByWinRate(matching)
        : sort === 'vp'
          ? sortByVpCost(
              matching,
              currentSets.sets,
              catalogState.vpCatalog,
              savedFormat
            )
          : matching
    );
  });
  const unrecorded = $derived(
    collection === 'saved' && currentSets.sets
      ? unrecordedMembers(currentSets.sets, entries)
      : []
  );
  let pendingId = $state('');
  let listRegion = $state<HTMLDivElement>();
  let listScroll: { x: number; y: number } | null = null;
  let listOpener: HTMLElement | null = null;
  const label = $derived(collection === 'saved' ? 'Saved' : 'Wishlist');
  const route = $derived(`/${collection}`);
  const selectedId = $derived(page.url.searchParams.get('team'));
  const showEmpty = $derived(
    selectedId === null && loaded && !storageError && !entries.length
  );
  const selectedEntry = $derived(
    entries.find((entry) => entry.id === selectedId)
  );

  beforeNavigate(({ from, to }) => {
    if (
      from?.route.id !== route ||
      to?.route.id !== route ||
      from.url.searchParams.has('team') ||
      !to.url.searchParams.has('team')
    )
      return;
    listScroll = { x: window.scrollX, y: window.scrollY };
    const active = document.activeElement;
    listOpener =
      active instanceof HTMLElement && listRegion?.contains(active)
        ? active
        : null;
  });

  afterNavigate(({ from, to }) => {
    if (
      from?.route.id !== route ||
      to?.route.id !== route ||
      !from.url.searchParams.has('team') ||
      to.url.searchParams.has('team') ||
      !listScroll
    )
      return;
    const { x: left, y: top } = listScroll;
    const restore = () => window.scrollTo({ left, top, behavior: 'instant' });
    void tick().then(() => {
      if (page.route.id !== route || page.url.searchParams.has('team')) return;
      if (listOpener?.isConnected) listOpener.focus({ preventScroll: true });
      restore();
      afterFrame(restore);
    });
  });

  export function refresh() {
    try {
      const saved = teamStore.teams();
      entries = orderTeams(saved, catalogState.format);
      otherFormat =
        battleFormats.find(
          (format) =>
            format !== catalogState.format &&
            orderTeams(saved, format).length > 0
        ) ?? null;
      storageError = '';
    } catch {
      entries = [];
      otherFormat = null;
      storageError =
        'Saved teams could not be read. Check app storage access. Existing data has been left untouched.';
    }
    loaded = true;
  }

  function readFavoritesOnly(): boolean {
    try {
      return localStorage.getItem(savedFavoritesKey) !== '0';
    } catch {
      return true;
    }
  }

  function readSort(): Sort {
    try {
      return parseSort(localStorage.getItem(sortKey));
    } catch {
      return 'manual';
    }
  }

  function setSort(value: string) {
    sort = parseSort(value);
    try {
      localStorage.setItem(sortKey, sort);
    } catch {
      return;
    }
  }

  function setFavoritesOnly(value: boolean) {
    favoritesOnly = value;
    try {
      localStorage.setItem(savedFavoritesKey, value ? '1' : '0');
    } catch {
      return;
    }
  }

  function readWithEvsOnly(): boolean {
    try {
      return localStorage.getItem(wishlistEvsKey) === '1';
    } catch {
      return false;
    }
  }

  function setWithEvsOnly(value: boolean) {
    withEvsOnly = value;
    try {
      localStorage.setItem(wishlistEvsKey, value ? '1' : '0');
    } catch {
      return;
    }
  }

  function setRegulations(next: string[]) {
    regulations = next;
    writeWishlistRegulations(localStorage, next);
  }

  function setFilters(next: MemberFilter[]) {
    filters = next;
    storeFilters(localStorage, collection, catalogState.format, next);
  }

  function clearFilters() {
    setFilters([]);
    if (regulations.length) setRegulations([]);
    if (withEvsOnly) setWithEvsOnly(false);
  }

  onMount(() => {
    ready = true;
    sort = readSort();
    if (setFavorite) favoritesOnly = readFavoritesOnly();
    if (collection === 'wishlist') {
      withEvsOnly = readWithEvsOnly();
      regulations = readWishlistRegulations(localStorage);
    }
    refresh();
  });

  $effect(() => {
    void sync.revision;
    void catalogState.format;
    if (ready) untrack(refresh);
  });

  $effect(() => {
    const format = catalogState.format;
    untrack(() => setFilters(storedFilters(localStorage, collection, format)));
  });

  async function reorder(
    orderedIds: string[],
    expectedIds: string[]
  ): Promise<boolean> {
    errorMessage = '';
    inlineError = false;
    try {
      const next = await reorderTeams(
        teamStore,
        orderedIds,
        expectedIds,
        catalogState.format
      );
      refresh();
      if (next) void pushNow();
      return true;
    } catch (error) {
      refresh();
      errorMessage =
        error instanceof SavedTeamError
          ? error.message
          : `Could not reorder ${label}. Existing saved teams have been left untouched.`;
      return false;
    }
  }

  function recordUnrecorded() {
    errorMessage = '';
    inlineError = false;
    try {
      if (!currentSetOwnerMatches()) {
        currentSets.refresh();
        errorMessage = currentSets.error;
        return;
      }
      const members = unrecordedMembers(
        readCurrentSets(localStorage),
        orderTeams(teamStore.teams(), catalogState.format)
      );
      if (!members.length) {
        currentSets.refresh();
        notify('No in-game sets to record.');
        return;
      }
      saveCurrentSets(
        localStorage,
        prepareCurrentSets(localStorage, members),
        new Map()
      );
      announceCurrentSetsChanged();
      notify(
        `Recorded ${members.length} in-game ${members.length === 1 ? 'set' : 'sets'} on this device.`
      );
    } catch (error) {
      currentSets.refresh();
      errorMessage =
        error instanceof Error
          ? error.message
          : 'Could not record in-game sets. Existing in-game sets were left untouched.';
    }
  }

  async function use(entry: SavedTeam) {
    if (pendingId || !useTeam) return;
    pendingId = entry.id;
    errorMessage = '';
    inlineError = false;
    let promoted: SavedTeam;
    try {
      promoted = await useTeam(teamStore, entry.id);
    } catch (error) {
      errorMessage =
        error instanceof SavedTeamError
          ? error.message
          : 'Could not move this team to Saved. Check app storage access and available space. Nothing was changed.';
      pendingId = '';
      refresh();
      return;
    }
    void pushNow();
    try {
      await goto(
        (resolve('saved') +
          '?team=' +
          encodeURIComponent(promoted.id)) as ResolvedPathname
      );
    } catch {
      errorMessage = 'Could not open Saved. Your team was saved.';
      refresh();
    }
    notify('Team moved to Saved.');
    pendingId = '';
  }

  async function updateFlag(run: () => Promise<unknown>) {
    if (pendingId) return;
    errorMessage = '';
    inlineError = false;
    try {
      await run();
      void pushNow();
    } catch (error) {
      errorMessage =
        error instanceof SavedTeamError
          ? error.message
          : 'Could not update this team. Existing saved teams have been left untouched.';
    }
    refresh();
  }

  const toggleFavorite = (entry: SavedTeam) =>
    setFavorite &&
    updateFlag(() => setFavorite(teamStore, entry.id, !entry.favorite));

  const toggleCurrent = (entry: SavedTeam) =>
    setCurrent &&
    updateFlag(async () => {
      await setCurrent(teamStore, entry.id, !entry.current);
      if (!entry.current) autoRecordTeam(entry);
    });

  async function remove(entry: SavedTeam) {
    if (pendingId) return;
    if (
      !confirm(
        collection === 'saved'
          ? `Delete “${entry.name}” and its record?`
          : `Remove “${entry.name}” from ${label}?`
      )
    )
      return;
    pendingId = entry.id;
    errorMessage = '';
    inlineError = false;
    const index = visibleEntries.findIndex(({ id }) => id === entry.id);
    const wasSelected = selectedId === entry.id;
    try {
      await removeTeam(teamStore, entry.id);
    } catch (error) {
      errorMessage =
        error instanceof SavedTeamError
          ? error.message
          : 'Could not remove this team. Existing saved teams have been left untouched.';
      pendingId = '';
      refresh();
      return;
    }
    void pushNow();
    notify(collection === 'saved' ? 'Team deleted.' : `Removed from ${label}.`);
    refresh();
    pendingId = '';
    if (wasSelected) {
      try {
        await goto(resolve(collection));
      } catch {
        errorMessage = `Team removed, but ${label} could not be opened.`;
        return;
      }
    }
    await tick();
    const rows = document.querySelectorAll<HTMLElement>(
      collection === 'saved' ? '[data-swipe-left]' : '[data-wishlist-use]'
    );
    const next = rows[Math.min(index, visibleEntries.length - 1)];
    if (next) {
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'center' });
    } else {
      document.querySelector<HTMLElement>('nav[aria-label="Main"] a')?.focus();
    }
  }
</script>

<svelte:head>
  <title
    >{selectedEntry
      ? `${savedTeamHeading(selectedEntry).title} — ${label}`
      : label} — Champion's Atlas</title
  >
</svelte:head>

{#snippet evControls()}
  <RegulationFilter
    teams={pickerTeams}
    selected={regulations}
    onchange={setRegulations}
  />
  <WithEvsToggle pressed={withEvsOnly} onchange={setWithEvsOnly} />
{/snippet}

{#snippet listActions()}
  <SortMenu
    label={`Sort ${label}`}
    value={sort}
    options={sortOptions}
    onchange={setSort}
    disabled={currentSets.sets?.length ? undefined : 'vp'}
  />
  {#if setFavorite}
    <Button
      type="button"
      variant="quiet"
      class={[
        'shrink-0 max-sm:h-11 max-sm:min-w-11 max-sm:px-1',
        favoritesOnly && 'text-primary',
      ]}
      aria-pressed={favoritesOnly}
      onclick={() => setFavoritesOnly(!favoritesOnly)}
    >
      <Star
        class="size-4 {favoritesOnly ? 'fill-current' : ''}"
        aria-hidden="true"
      />
      <span class="max-sm:sr-only">Favorites</span>
    </Button>
  {/if}
{/snippet}

{#snippet alert(message: string)}
  <p
    role="alert"
    class="plate mt-2 max-w-[68ch] px-4 py-3 text-body leading-relaxed"
    style="color: var(--color-error-content)"
  >
    {message}
  </p>
{/snippet}

{#snippet loading()}
  <p class="mt-6 text-body text-base-content/70">Loading {label}…</p>
{/snippet}

<main
  id="main"
  class="app-container pt-2 pb-8 sm:pb-12 {showEmpty ? 'flex flex-col' : ''}"
>
  <div bind:this={listRegion} data-page-under hidden={selectedId !== null}>
    <PageHeader title={label} {tagline}>
      {#snippet action()}
        {#if !showEmpty}{@render addAction?.('-me-2 shrink-0 px-2')}{/if}
      {/snippet}
    </PageHeader>
    {@render importForm?.()}
    {#if unrecorded.length}
      <Button
        type="button"
        variant="quiet"
        class="min-h-11"
        disabled={!ready || !!pendingId || busy}
        onclick={recordUnrecorded}
      >
        <Save class="size-4" aria-hidden="true" />
        <span>
          Record {unrecorded.length} in-game {unrecorded.length === 1
            ? 'set'
            : 'sets'}
        </span>
      </Button>
    {/if}
    {#if !inlineError && errorMessage}
      {@render alert(errorMessage)}
    {/if}
    {#if storageError}
      {@render alert(storageError)}
    {/if}
    {@render shareRecovery?.()}
    {#if !loaded}
      {@render loading()}
    {:else if !storageError}
      {#if entries.length}
        <PokemonFilters
          teams={pickerTeams}
          {filters}
          {toggles}
          onchange={setFilters}
          onclear={clearFilters}
          actions={listActions}
          controls={collection === 'wishlist' ? evControls : undefined}
        />
        <p
          aria-live="polite"
          aria-atomic="true"
          class="value mt-3 border-b pb-1.5 font-semibold tracking-wide"
        >
          {visibleEntries.length} matching {catalogState.format}
          {visibleEntries.length === 1 ? 'team' : 'teams'}
        </p>
        {#if (filtered || sort !== 'manual') && entries.length > 1}
          <p class="provenance mt-2">
            {sort !== 'manual'
              ? `Switch to Manual order to reorder ${label}.`
              : favoritesOnly
                ? 'Turn off Favorites to reorder Saved.'
                : withEvsOnly
                  ? 'Turn off With EVs only to reorder Wishlist.'
                  : regulations.length
                    ? 'Remove the regulation filter to reorder Wishlist.'
                    : `Clear filters to reorder ${label}.`}
          </p>
        {/if}
        {#if visibleEntries.length}
          <WishlistList
            {collection}
            entries={visibleEntries}
            disabled={!ready || !!pendingId || busy}
            sortable={sort === 'manual' && !filtered && entries.length > 1}
            displayTeam={displaySavedTeam}
            onuse={useTeam ? use : undefined}
            onremove={remove}
            onreorder={reorder}
            onfavorite={setFavorite ? toggleFavorite : undefined}
            oncurrent={setCurrent ? toggleCurrent : undefined}
          />
        {:else if favoritesOnly && !filters.length}
          <div class="plate mt-2 max-w-xl px-4 py-3">
            <h2 class="text-lg leading-tight font-extrabold">
              No favorite teams yet
            </h2>
            <p class="mt-2 text-body leading-relaxed">
              Star a team to list it here.
            </p>
            <Button
              type="button"
              variant="quiet"
              class="-ms-2 mt-1 min-h-11"
              onclick={() => setFavoritesOnly(false)}
            >
              Show all
            </Button>
          </div>
        {:else if withEvsOnly && !filters.length && !regulations.length}
          <div class="plate mt-2 max-w-xl px-4 py-3">
            <h2 class="text-lg leading-tight font-extrabold">
              No teams with EV spreads
            </h2>
            <p class="mt-2 text-body leading-relaxed">
              Turn off With EVs only to see every team.
            </p>
            <Button
              type="button"
              variant="quiet"
              class="-ms-2 mt-1 min-h-11"
              onclick={() => setWithEvsOnly(false)}
            >
              Show all
            </Button>
          </div>
        {:else}
          <div class="plate mt-2 max-w-xl px-4 py-3">
            <h2 class="text-lg leading-tight font-extrabold">
              No matching teams
            </h2>
            <p class="mt-2 text-body leading-relaxed">
              {filters.length
                ? 'Remove a Pokémon or clear filters to see more teams.'
                : withEvsOnly
                  ? 'Remove a regulation or turn off With EVs only to see more teams.'
                  : 'Remove a regulation to see more teams.'}
            </p>
          </div>
        {/if}
      {/if}
    {/if}
  </div>
  {#if showEmpty}
    {@const EmptyIcon = collection === 'saved' ? Folder : Bookmark}
    <section
      aria-labelledby="collection-empty"
      class="flex flex-1 flex-col items-center justify-center py-10 text-center"
    >
      <EmptyIcon class="size-8 text-base-content/40" aria-hidden="true" />
      <h2
        id="collection-empty"
        class="mt-3 font-display text-lg leading-tight font-bold tracking-tight"
      >
        {emptyTitle}
      </h2>
      <p
        class="mt-2 max-w-[34ch] text-body leading-relaxed text-base-content/70"
      >
        {empty}
      </p>
      <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
        <Button href={resolve('?browse=all')} variant="primary">
          Browse teams
        </Button>
        {@render addAction?.('')}
      </div>
      {#if otherFormat}
        <p class="provenance mt-4 max-w-[34ch]">
          To see your {otherFormat} teams, set Battle format to {otherFormat ===
          'singles'
            ? 'Singles'
            : 'Doubles'} in Settings.
        </p>
      {/if}
    </section>
  {/if}
  {#if selectedId !== null}
    {#if !loaded || storageError || !selectedEntry}
      <h1 class="sr-only">{label}</h1>
    {/if}
    <div
      class="bleed sticky top-[var(--app-header-height,0px)] z-30 border-b border-base-300 bg-base-200 py-1 phone-landscape:py-0"
    >
      <a
        data-swipe-back
        href={resolve(collection)}
        class="provenance inline-flex min-h-11 items-center gap-2 text-detail outline-none hover:text-base-content phone-landscape:min-h-9"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        Back to {label}
      </a>
    </div>
    {#if !inlineError && errorMessage}
      {@render alert(errorMessage)}
    {/if}
    {@render shareRecovery?.()}
    {#if !loaded}
      {@render loading()}
    {:else if storageError}
      {@render alert(storageError)}
    {:else if selectedEntry}
      {#key selectedEntry.id}
        {#if collection === 'saved'}
          <SavedTeamEditor
            teamId={selectedEntry.id}
            busy={!!pendingId}
            onchange={refresh}
            ondelete={() => remove(selectedEntry)}
          />
        {:else}
          <WishlistTeamView
            entry={selectedEntry}
            match={resolveCatalogTeam(
              selectedEntry.original,
              catalogState.catalog.teams
            )}
            disabled={!ready || !!pendingId}
            onuse={() => use(selectedEntry)}
            onremove={() => remove(selectedEntry)}
          />
        {/if}
      {/key}
    {:else}
      <div class="plate mt-6 max-w-xl px-4 py-3">
        <p role="status" class="text-body leading-relaxed">
          This team is no longer in {label}.
        </p>
        <div class="mt-3">
          <Button href={resolve(collection)} variant="quiet" class="min-h-11">
            Back to {label}
          </Button>
        </div>
      </div>
    {/if}
  {/if}
</main>
