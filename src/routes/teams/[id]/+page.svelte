<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { DropdownMenu } from 'bits-ui';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import BookmarkCheck from '@lucide/svelte/icons/bookmark-check';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import FileText from '@lucide/svelte/icons/file-text';
  import Folder from '@lucide/svelte/icons/folder';
  import Modal from '#lib/components/Modal.svelte';
  import FullSetDialog from '#lib/components/FullSetDialog.svelte';
  import HelpButton from '#lib/components/HelpButton.svelte';
  import TeamSetGrid from '#lib/components/TeamSetGrid.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { copyText } from '#lib/clipboard.js';
  import { notify } from '#lib/notifications.js';
  import {
    bestEvidence,
    evidence,
    evidenceGrade,
    inferenceSource,
    isPasteUrl,
    listingReason,
    regulationLabel,
    reportUrl,
    sourceRows,
    teamHeading,
    youtubeChannelNames,
    type Member,
    type Team,
  } from '#lib/catalog.js';
  import { teamFormat } from '#lib/battle-format.js';
  import { activeSpreadSource } from '#lib/spread-provenance.js';
  import { exportPaste, type SavedTeam } from '#lib/workbench.js';
  import { normalizeSet } from '#lib/paste.js';
  import {
    openCatalogTeam,
    readSavedTeamsState,
    toggleCatalogWishlist,
  } from '#lib/saved-team-actions.js';
  import { wishlistedCatalogEntries } from '#lib/team-collections.js';
  import { legalRegulations } from '#lib/rosters.js';
  import {
    catalogState,
    flaggedRulesUrl,
    setRegulationOverride,
  } from '#lib/catalog-runtime.svelte.js';
  import { sync, syncRegulations } from '#lib/sync.svelte.js';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  const team: Team = $derived(
    catalogState.catalog.teams.find((entry) => entry.id === data.team.id) ??
      data.team
  );
  const heading = $derived(teamHeading(team.name, team));
  const currentRegulation = $derived(catalogState.catalog.currentRegulation);
  const paste = $derived(team.paste ? exportPaste(team.members) : '');
  const hasActiveEnrichment = $derived(
    team.members.some((member) => activeSpreadSource(member) !== null)
  );
  const originalPaste = $derived(
    team.paste
      ? team.paste
          .split(/\n\s*\n/)
          .map((set) => normalizeSet(set))
          .join('\n\n')
      : ''
  );
  const strongest = $derived(bestEvidence(team, currentRegulation));
  const reason = $derived(strongest.none ? listingReason(team) : null);
  const channels = $derived(youtubeChannelNames(team.reports));
  let ready = $state(false);
  let copyError = $state('');
  let saved = $state.raw<readonly SavedTeam[]>([]);
  let failedCopyText = $state('');
  let savedError = $state('');
  let actionError = $state('');
  let pending = $state(false);
  let selectedMember = $state.raw<Member | null>(null);
  let pasteOpen = $state(false);
  const wishlisted = $derived(wishlistedCatalogEntries(saved, team).length > 0);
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
  async function wishlist() {
    if (pending) return;
    pending = true;
    actionError = '';
    const result = await toggleCatalogWishlist(team);
    refreshSaved();
    actionError = result.error;
    if (result.status) notify(result.status);
    pending = false;
  }
  function setRegulation(select: HTMLSelectElement) {
    if (setRegulationOverride(team.id, select.value || null)) actionError = '';
    else {
      select.value = team.regulationSetByUser ? team.regulation : '';
      actionError = 'Regulation could not be saved on this device.';
    }
    void syncRegulations();
  }
  async function useTeam() {
    if (pending) return;
    pending = true;
    actionError = '';
    const error = await openCatalogTeam(team);
    if (error) actionError = error;
    else refreshSaved();
    pending = false;
  }

  function back(event: MouseEvent) {
    if (
      !page.state.fromCatalog ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    history.back();
  }
  async function copy(text: string, label: string) {
    const ok = await copyText(text);
    copyError = ok
      ? ''
      : 'Copy unavailable. Select and copy the text in the field below.';
    failedCopyText = ok ? '' : text;
    if (ok) notify(`${label} copied.`);
  }
</script>

<svelte:head>
  <title>{heading.title} — Champion's Atlas</title>
</svelte:head>

<main id="main" class="app-container max-w-5xl pt-2 pb-6 sm:pb-10">
  <div
    class="bleed sticky top-[var(--app-header-height,0px)] z-30 border-b border-base-300 bg-base-200 py-1 phone-landscape:py-0"
  >
    <a
      data-swipe-back
      href={resolve(`?${page.url.searchParams}`)}
      onclick={back}
      class="provenance inline-flex min-h-11 items-center gap-2 text-detail outline-none hover:text-base-content phone-landscape:min-h-9"
    >
      <ArrowLeft class="size-4" aria-hidden="true" />
      Back to teams
    </a>
  </div>

  <div class="mt-4">
    <div class="min-w-0">
      <h1
        class="w-fit max-w-3xl font-display text-title leading-tight font-bold tracking-tight wrap-anywhere sm:text-3xl"
      >
        {heading.title}
      </h1>
      <p class="provenance mt-1">
        {team.creator
          ? `By ${team.creator}`
          : channels.length
            ? `Shared by ${channels.join(', ')}`
            : 'By an unlisted creator'}
      </p>
      <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {#if team.regulation === 'Unknown' || team.regulationSetByUser}
          <select
            aria-label="Regulation"
            class="select min-h-11 w-auto text-base sm:text-sm"
            disabled={!ready}
            value={team.regulationSetByUser ? team.regulation : ''}
            onchange={(event) => setRegulation(event.currentTarget)}
          >
            <option value="">Regulation unknown</option>
            {#each legalRegulations(team.members) as regulation (regulation)}
              <option value={regulation}>{regulationLabel(regulation)}</option>
            {/each}
          </select>
          {#if team.regulationSetByUser}<span class="provenance">
              Set by you
            </span>{/if}
        {:else}
          <span class="detail-badge">{regulationLabel(team.regulation)}</span>
        {/if}
        <HelpButton topic="regulation" label="About regulations" />
        <span class="detail-badge" data-grade={evidenceGrade(strongest.level)}>
          {reason?.label ?? strongest.label}
        </span>
        {#if team.regulationInference}
          <a
            class="provenance inline-flex min-h-11 link items-center gap-1.5"
            href={team.regulationInference.sourceUrl}
            target="_blank"
            rel="external noreferrer"
          >
            Regulation inferred from {inferenceSource(
              team.regulationInference.method
            )} date ({team.regulationInference.publishedAt})
            <ExternalLink class="size-3.5" aria-hidden="true" />
          </a>
        {/if}
        <span class="provenance">
          Shared {team.publishedAt || 'date unknown'}
        </span>
      </div>
    </div>

    <div
      class="mt-2 grid gap-2 {paste || isPasteUrl(team.pasteUrl)
        ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem]'
        : 'grid-cols-2'}"
    >
      <Button
        variant="quiet"
        class="min-h-11 w-full min-w-0 justify-center"
        disabled={!ready || savedError !== '' || pending}
        onclick={useTeam}
      >
        <Folder class="size-4" aria-hidden="true" />
        <span>Save</span>
      </Button>
      <Button
        variant="quiet"
        class="catalog-wishlist-button min-h-11 w-full min-w-0 justify-center transition-[scale] ease-(--motion-ease) hover:text-base-content/70"
        aria-label="Wishlist"
        aria-pressed={wishlisted}
        title={wishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
        disabled={!ready || savedError !== '' || pending}
        onclick={wishlist}
      >
        {#if wishlisted}
          <BookmarkCheck class="size-4" aria-hidden="true" />
        {:else}
          <Bookmark class="size-4" aria-hidden="true" />
        {/if}
        <span>Wishlist</span>
      </Button>
      {#if paste || isPasteUrl(team.pasteUrl)}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                variant="quiet"
                size="icon-compact"
                class="h-11 min-h-11 w-11 min-w-11"
                aria-label="More actions"
              >
                <Ellipsis class="size-4" aria-hidden="true" />
              </Button>
            {/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              side="bottom"
              align="end"
              sideOffset={8}
              class="surface popover-motion z-50 min-w-48 p-1 text-base-content shadow-lg outline-none"
            >
              {#if paste}
                <DropdownMenu.Item
                  class="option-row"
                  onSelect={() =>
                    copy(
                      paste,
                      isPasteUrl(team.pasteUrl)
                        ? 'Team paste'
                        : 'Published sets'
                    )}
                >
                  <Copy class="size-4" aria-hidden="true" />
                  {isPasteUrl(team.pasteUrl)
                    ? 'Copy team'
                    : 'Copy published sets'}
                </DropdownMenu.Item>
              {/if}
              {#if isPasteUrl(team.pasteUrl)}
                <DropdownMenu.Item class="option-row">
                  {#snippet child({ props })}
                    <a
                      {...props}
                      href={team.pasteUrl}
                      target="_blank"
                      rel="external noreferrer"
                    >
                      <ExternalLink class="size-4" aria-hidden="true" />
                      Open original paste
                    </a>
                  {/snippet}
                </DropdownMenu.Item>
              {/if}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      {/if}
    </div>

    {#if savedError || actionError}<p
        role="alert"
        class="mt-2 text-body leading-relaxed"
        style="color: var(--color-error-content)"
      >
        {savedError || actionError}
      </p>{/if}

    <p role="alert" class="mt-2 text-sm text-base-content/70 empty:hidden">
      {copyError}
    </p>
    {#if failedCopyText}
      <label class="mt-2 block text-sm text-base-content/70">
        Team text to copy
        <textarea
          class="textarea mt-1.5 min-h-28 w-full font-mono text-xs"
          readonly
          onclick={(event) => event.currentTarget.select()}
          value={failedCopyText}></textarea>
      </label>
    {/if}

    <section aria-label="Pokémon sets" class="mt-4">
      <h2
        class="mb-2 border-b border-base-300 pb-2 text-heading leading-tight font-extrabold"
      >
        Pokémon sets
      </h2>

      {#if team.pasteError}<p class="provenance mb-3">
          Some published details could not be loaded. {team.pasteError}
        </p>{/if}

      {#if !isPasteUrl(team.pasteUrl)}<p class="provenance mb-3">
          {team.paste
            ? 'Only published details are included; missing set fields remain unknown.'
            : 'Only the published roster is available; set details are unknown.'}
        </p>{/if}

      <TeamSetGrid
        members={team.members}
        format={teamFormat(team)}
        onopen={ready
          ? (index) => (selectedMember = team.members[index])
          : undefined}
      />
    </section>

    <section aria-labelledby="results-heading" class="mt-10">
      <h2
        id="results-heading"
        class="border-b border-base-300 pb-2 text-heading font-extrabold wrap-break-word"
      >
        Results & sources
      </h2>
      <ul class="plate mt-4 divide-y">
        {#each sourceRows(team.reports) as row, index (index)}
          {#if row.kind === 'youtube'}
            <li
              class="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <p class="value">
                {row.channel}
              </p>
              <Button
                href={row.url}
                variant="quiet"
                target="_blank"
                rel="external noreferrer"
              >
                <ExternalLink aria-hidden="true" />{row.watch
                  ? 'Watch on YouTube'
                  : 'View channel'}
              </Button>
            </li>
          {:else}
            {@const report = row.report}
            {@const result = evidence(
              report,
              team.regulation,
              currentRegulation
            )}
            {@const url = reportUrl(team.id, report)}
            {@const rulesUrl = flaggedRulesUrl(team.id, report)}
            <li
              class="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div class="min-w-0">
                {#if team.reports.length > 1 && !result.none}<span
                    class="stamp"
                    data-grade={evidenceGrade(result.level)}
                  >
                    {result.label}
                  </span>{/if}
                <div
                  class="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5"
                >
                  <p class="value">
                    {report.event || 'Event not listed'}
                  </p>
                  {#if result.platform !== 'Unknown'}<p class="term">
                      {result.platform}
                    </p>{/if}
                  {#if report.entrants !== undefined}<p class="provenance">
                      {report.entrants} players
                    </p>{/if}
                  {#if rulesUrl}<HelpButton
                      warning
                      topic="custom-rules"
                      label="About possible custom rules"
                      class="hit-area size-7 self-center p-0 max-md:size-7"
                    />{/if}
                </div>
              </div>
              {#if url}<div class="flex flex-wrap items-center gap-1">
                  {#if rulesUrl}<Button
                      href={rulesUrl}
                      variant="quiet"
                      target="_blank"
                      rel="external noreferrer"
                    >
                      <ExternalLink aria-hidden="true" />Tournament rules
                    </Button>{/if}
                  <Button
                    href={url}
                    variant="quiet"
                    target="_blank"
                    rel="external noreferrer"
                  >
                    <ExternalLink aria-hidden="true" />Original source
                  </Button>
                </div>{/if}
            </li>
          {/if}
        {/each}
      </ul>
      {#if team.sheetIds.length > 0}
        <p class="provenance mt-3">
          Sheet entries: {team.sheetIds.join(', ')}. Pastes can use base species
          names while the sheet lists Mega forms.
        </p>
      {/if}
    </section>
    {#if paste}
      <Button
        variant="quiet"
        class="-ms-3 mt-6"
        aria-haspopup="dialog"
        onclick={() => (pasteOpen = true)}
      >
        <FileText class="size-4" aria-hidden="true" />
        Published paste text
      </Button>
      {#if pasteOpen}
        <Modal
          title="Published paste text"
          closeLabel="Close"
          onclose={() => (pasteOpen = false)}
        >
          <div class="space-y-3">
            {#if team.pasteNotes}<p class="term">
                Paste notes (may differ from the listed regulation): {team.pasteNotes}
              </p>{/if}
            {#if hasActiveEnrichment}<p class="provenance">
                Copy and Save include linked creator additions; the original
                paste text below does not.
              </p>{/if}
            <pre
              class="overflow-x-auto font-mono text-xs leading-6">{originalPaste}</pre>
          </div>
        </Modal>
      {/if}
    {/if}
    {#if selectedMember}
      <FullSetDialog
        member={selectedMember}
        scope={{ members: team.members, format: teamFormat(team) }}
        onclose={() => (selectedMember = null)}
      />
    {/if}
  </div>
</main>

<style>
  .detail-badge {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    padding: 0.25rem 0.5rem;
    color: var(--color-muted);
    background: var(--color-base-200);
    border: none;
    border-radius: var(--radius-field);
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .detail-badge[data-grade='qualified'],
  .detail-badge[data-grade='source'] {
    color: var(--color-primary);
    background: color-mix(
      in oklab,
      var(--color-primary) 10%,
      var(--color-base-100)
    );
  }

  .detail-badge[data-grade='strong'] {
    color: var(--color-accent-content);
    background: var(--color-accent);
  }
</style>
