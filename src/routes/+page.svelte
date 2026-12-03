<script lang="ts">
  import { afterNavigate, goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { SvelteSet } from 'svelte/reactivity';
  import { flushSync, onMount } from 'svelte';
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import BookmarkCheck from '@lucide/svelte/icons/bookmark-check';
  import PokemonFilters from '#lib/components/PokemonFilters.svelte';
  import RegulationFilter from '#lib/components/RegulationFilter.svelte';
  import SortMenu from '#lib/components/SortMenu.svelte';
  import TeamCard from '#lib/components/TeamCard.svelte';
  import WithEvsToggle from '#lib/components/WithEvsToggle.svelte';
  import { hasCompleteEvs } from '#lib/paste.js';
  import {
    browseKeys,
    browseStorageKey,
    type SavedTeam,
  } from '#lib/workbench.js';
  import {
    matchesRegulation,
    readRegulations,
    regulationChips,
    writeRegulations,
  } from '#lib/regulation-filter.js';
  import { notify } from '#lib/notifications.js';
  import {
    readSavedTeamsState,
    toggleCatalogWishlist,
  } from '#lib/saved-team-actions.js';
  import { wishlistedCatalogEntries } from '#lib/team-collections.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import { createCurrentSetRegistry } from '#lib/current-set-registry.svelte.js';
  import { sync } from '#lib/sync.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    readFilters,
    writeFilters,
    matchesTeam,
    compareBrowseTeams,
    type MemberFilter,
    type Team,
  } from '#lib/catalog.js';
  import { sortByVpCost } from '#lib/vp-cost.js';
  const browseSortOptions = [
    ['default', 'Best results'],
    ['vp', 'VP spend'],
  ] as const;
  let storageError = $state(false);
  let ready = $state(false);
  let saved = $state.raw<readonly SavedTeam[]>([]);
  let savedError = $state('');
  let actionError = $state('');
  let pager = $state<HTMLElement>();
  let jumping = $state(false);
  let pageInput = $state<HTMLInputElement>();
  const pending = new SvelteSet<string>();
  const currentSets = createCurrentSetRegistry();
  const catalog = $derived(catalogState.catalog);
  const teams: Team[] = $derived(catalog.teams);
  const current = $derived(catalog.currentRegulation);
  const filterState = $derived.by(() => {
    try {
      return {
        filters: readFilters(new URL(page.url.href).searchParams),
        error: '',
      };
    } catch {
      return {
        filters: [],
        error: 'This filter link is invalid. Clear filters to start again.',
      };
    }
  });
  const filters = $derived(filterState.filters);
  const regulations = $derived(readRegulations(page.url.searchParams));
  const newOnly = $derived(page.url.searchParams.get('new') === '1');
  const withEvsOnly = $derived(page.url.searchParams.get('evs') === '1');
  const toggles = $derived([
    ...(newOnly
      ? [{ label: 'New teams only', onremove: () => changeOption('new', '') }]
      : []),
    ...regulationChips(regulations, changeRegulations),
    ...(withEvsOnly
      ? [{ label: 'With EVs only', onremove: () => changeOption('evs', '') }]
      : []),
  ]);
  const sortByVp = $derived(page.url.searchParams.get('sort') === 'vp');
  const results = $derived.by(() => {
    if (filterState.error) return [];
    const ranked = teams
      .filter(
        (team) =>
          matchesRegulation(team.regulation, regulations) &&
          (!newOnly || catalogState.freshIds.has(team.id)) &&
          (!withEvsOnly || hasCompleteEvs(team)) &&
          matchesTeam(team, filters)
      )
      .sort((a, b) => compareBrowseTeams(a, b, current));
    return sortByVp
      ? sortByVpCost(ranked, currentSets.sets, catalogState.vpCatalog)
      : ranked;
  });
  const pageSize = 6;
  const pageCount = $derived(Math.max(1, Math.ceil(results.length / pageSize)));
  const pageNumber = $derived(
    Math.min(
      pageCount,
      Math.max(
        1,
        Number.parseInt(page.url.searchParams.get('page') || '1') || 1
      )
    )
  );
  const visible = $derived(
    results.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)
  );
  const visibleKey = $derived(visible.map((team) => team.id).join());

  function browseParams(params: URLSearchParams) {
    const result = writeRegulations(
      writeFilters(new URLSearchParams(), readFilters(params)),
      readRegulations(params)
    );
    const pageValue = params.get('page');

    if (pageValue && /^\d+$/.test(pageValue) && Number(pageValue) > 1)
      result.set('page', pageValue);

    if (params.get('new') === '1') result.set('new', '1');
    if (params.get('evs') === '1') result.set('evs', '1');
    if (params.get('sort') === 'vp') result.set('sort', 'vp');

    return result;
  }

  function rememberBrowse(params: URLSearchParams) {
    try {
      localStorage.setItem(browseStorageKey, params.toString());
    } catch {
      storageError = true;
    }
  }

  function navigate(
    params: URLSearchParams,
    preservePosition = true,
    hash = ''
  ) {
    const canonical = browseParams(params);
    rememberBrowse(canonical);
    const query = canonical.toString();

    void goto(resolve(`?${query}${hash}`), {
      replace: true,
      reset: false,
    }).then(() => {
      if (!preservePosition && pager?.previousElementSibling)
        window.scrollBy(
          0,
          pager.previousElementSibling.getBoundingClientRect().bottom -
            pager.getBoundingClientRect().top
        );
    });
  }

  function restoreBrowse() {
    if (page.url.pathname !== resolve('/')) return;

    if (browseKeys.some((key) => page.url.searchParams.has(key))) {
      try {
        rememberBrowse(browseParams(new URL(page.url.href).searchParams));
      } catch {}
      return;
    }

    try {
      const saved = localStorage.getItem(browseStorageKey);
      if (saved !== null) {
        const params = new URLSearchParams(saved);
        if (!browseKeys.some((key) => params.has(key))) return;
        navigate(params, true, page.url.hash);
      }
    } catch (error) {
      if (error instanceof DOMException) storageError = true;
    }
  }

  afterNavigate(restoreBrowse);
  onMount(() => {
    ready = true;
  });
  $effect(() => {
    void sync.revision;
    if (ready) refreshSaved();
  });
  function refreshSaved() {
    const state = readSavedTeamsState();
    saved = state.saved;
    savedError = state.error;
  }
  async function wishlist(team: Team) {
    if (pending.has(team.id)) return;
    pending.add(team.id);
    actionError = '';
    const result = await toggleCatalogWishlist(team);
    refreshSaved();
    actionError = result.error;
    if (result.status) notify(result.status);
    pending.delete(team.id);
  }
  function changeFilters(next: MemberFilter[]) {
    navigate(writeFilters(new URL(page.url.href).searchParams, next));
  }
  function changeRegulations(next: string[]) {
    navigate(writeRegulations(new URL(page.url.href).searchParams, next));
  }
  function changeOption(key: string, value: string) {
    const params = new URL(page.url.href).searchParams;
    params.set(key, value);
    if (key !== 'page') params.delete('page');
    navigate(params, key !== 'page');
  }
  function startJump() {
    jumping = true;
    flushSync();
    pageInput?.focus();
    pageInput?.select();
  }
  function jumpToPage(value: string) {
    jumping = false;
    const typed = Number.parseInt(value, 10);
    if (Number.isNaN(typed)) return;
    const target = Math.min(Math.max(typed, 1), pageCount);
    if (target !== pageNumber) changeOption('page', String(target));
  }

  function clearFilters() {
    navigate(new URLSearchParams());
  }
</script>

<svelte:head>
  <title>Champion's Atlas — Find your next team</title>
</svelte:head>

<main id="main" class="app-container py-6 sm:py-8 phone-landscape:py-2">
  <header class="phone-landscape:sr-only">
    <h1
      class="font-display text-title leading-tight font-bold tracking-tight wrap-break-word sm:text-4xl"
    >
      Explore teams
    </h1>
    <p
      class="mt-1.5 max-w-[58ch] text-body leading-relaxed text-base-content/70"
    >
      Find a team for the Pokémon you want to use.
    </p>
  </header>

  {#if storageError}<p role="status" aria-live="polite" class="provenance mt-2">
      Filters can't be remembered on this device.
    </p>{/if}
  {#if savedError || actionError}<p
      role="alert"
      class="mt-2 text-body leading-relaxed"
      style="color: var(--color-error-content)"
    >
      {savedError || actionError}
    </p>{/if}

  <PokemonFilters {teams} {filters} {toggles} onchange={changeFilters}>
    {#snippet controls()}
      {#if catalogState.freshIds.size || newOnly}
        <label class="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            class="size-5 accent-primary"
            checked={newOnly}
            onchange={(event) =>
              changeOption('new', event.currentTarget.checked ? '1' : '')}
          />
          <span class="font-semibold">New teams only</span>
        </label>
      {/if}
      <RegulationFilter
        {teams}
        selected={regulations}
        onchange={changeRegulations}
      />
      <WithEvsToggle
        pressed={withEvsOnly}
        onchange={(value) => changeOption('evs', value ? '1' : '')}
      />
    {/snippet}
  </PokemonFilters>

  <section aria-label="Matching teams" class="mt-5 min-w-0">
    <div
      class={[
        'flex items-baseline justify-between gap-3 pb-1.5',
        pageCount > 1 || 'border-b',
      ]}
    >
      <p
        aria-live="polite"
        aria-atomic="true"
        class="value font-semibold tracking-wide"
      >
        {results.length}
        {catalogState.format}
        {results.length === 1 ? 'team' : 'teams'}
      </p>
      <div class="flex flex-wrap items-center gap-1">
        <SortMenu
          label="Sort teams"
          value={sortByVp ? 'vp' : 'default'}
          options={browseSortOptions}
          onchange={(value) => changeOption('sort', value === 'vp' ? 'vp' : '')}
          disabled={currentSets.sets?.length ? undefined : 'vp'}
        />
        {#if filters.length || regulations.length || newOnly || withEvsOnly || filterState.error}<Button
            type="button"
            variant="quiet"
            disabled={!ready}
            onclick={clearFilters}
          >
            Clear filters
          </Button>{/if}
      </div>
    </div>
    {#if pageCount > 1}
      <nav
        bind:this={pager}
        aria-label="Team result pages"
        class="bleed sticky top-[var(--app-header-height,0px)] z-30 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-base-300 bg-base-200 py-0.5 phone-landscape:py-0"
      >
        <div class="flex items-center gap-1 justify-self-start">
          <Button
            variant="quiet"
            size="dense"
            class="text-detail max-md:min-h-11"
            disabled={pageNumber === 1}
            onclick={() => changeOption('page', '1')}
          >
            First
          </Button>
          <Button
            variant="quiet"
            size="dense"
            class="text-detail max-md:min-h-11"
            disabled={pageNumber === 1}
            onclick={() => changeOption('page', String(pageNumber - 1))}
          >
            Previous
          </Button>
        </div>
        {#if jumping}
          <span
            class="provenance flex flex-wrap items-center justify-center gap-1 max-md:min-h-11"
          >
            Page
            <input
              bind:this={pageInput}
              aria-label="Go to page"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              class="input w-14 px-1 text-center input-sm"
              value={pageNumber}
              onblur={(event) => jumpToPage(event.currentTarget.value)}
              onkeydown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
            />
            of {pageCount}
          </span>
        {:else}
          <button
            type="button"
            class="provenance px-2 max-md:min-h-11"
            onclick={startJump}
          >
            Page {pageNumber} of {pageCount}
          </button>
        {/if}
        <Button
          variant="quiet"
          size="dense"
          class="justify-self-end text-detail max-md:min-h-11"
          disabled={pageNumber === pageCount}
          onclick={() => changeOption('page', String(pageNumber + 1))}
        >
          Next
        </Button>
      </nav>
    {/if}
    {#if !newOnly && visible.some((team) => catalogState.freshIds.has(team.id))}
      <p class="provenance my-2 flex items-center gap-2">
        <span
          aria-hidden="true"
          class="inline-block size-2 rounded-full bg-primary"
        ></span>
        Added in the latest update
      </p>
    {/if}
    {#if results.length}
      {#key visibleKey}
        <div class="enter-fade mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {#each visible as team (team.id)}
            <TeamCard
              {team}
              query={page.url.search}
              isNew={!newOnly && catalogState.freshIds.has(team.id)}
              showRegulation={regulations.length !== 1}
              currentSets={currentSets.sets}
            >
              {#snippet trailingActions()}
                {@const busy =
                  !ready || savedError !== '' || pending.has(team.id)}
                {@const isWishlisted =
                  wishlistedCatalogEntries(saved, team).length > 0}
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-compact"
                  class="catalog-wishlist-button size-11 transition-[scale] ease-(--motion-ease) hover:text-base-content/70"
                  aria-label="Wishlist"
                  aria-pressed={isWishlisted}
                  title={isWishlisted
                    ? 'Remove from Wishlist'
                    : 'Add to Wishlist'}
                  disabled={busy}
                  onclick={() => wishlist(team)}
                  data-swipe-right={isWishlisted ? undefined : ''}
                  data-swipe-left={isWishlisted ? '' : undefined}
                >
                  {#if isWishlisted}
                    <BookmarkCheck class="size-4" aria-hidden="true" />
                  {:else}
                    <Bookmark class="size-4" aria-hidden="true" />
                  {/if}
                </Button>
              {/snippet}
              {#snippet swipeRight()}
                <Bookmark class="size-5" />
                <span>Add to Wishlist</span>
              {/snippet}
              {#snippet swipeLeft()}
                <span>Remove</span>
                <Bookmark class="size-5" />
              {/snippet}
            </TeamCard>{/each}
        </div>
      {/key}
    {:else}
      <div class="plate px-6 py-10">
        <h2 class="text-lg leading-tight font-extrabold">
          {filterState.error ? 'Invalid filter link' : 'No matching teams'}
        </h2>
        <p class="mt-2 max-w-[46ch] text-body leading-relaxed">
          {filterState.error ||
            (newOnly
              ? 'No new teams match. Turn off New teams only or remove a filter.'
              : regulations.length
                ? 'No teams match the regulation filter. Remove a regulation or another filter.'
                : withEvsOnly
                  ? 'No teams with EV spreads match. Turn off With EVs only or remove a filter.'
                  : 'Try removing a Pokémon or one of its item, ability, or move filters.')}
        </p>
        <Button
          type="button"
          variant="quiet"
          class="mt-5"
          disabled={!ready}
          onclick={clearFilters}
        >
          Clear filters
        </Button>
      </div>
    {/if}
    <p class="provenance mt-8 max-w-3xl">
      Teams last updated {catalog.updatedAt.slice(0, 10)}. Teams and result
      claims via {#each catalog.sources as source, index (source.url)}<a
          class="underline underline-offset-2"
          href={source.url}
          target="_blank"
          rel="external noreferrer"
        >
          {source.name}
        </a>{index < catalog.sources.length - 1 ? ', ' : ''}{/each}.
    </p>
  </section>
</main>
