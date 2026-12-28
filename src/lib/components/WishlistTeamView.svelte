<script lang="ts">
  import { resolve } from '$app/paths';
  import Copy from '@lucide/svelte/icons/copy';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Folder from '@lucide/svelte/icons/folder';
  import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import FullSetDialog from '#lib/components/FullSetDialog.svelte';
  import MemberCard from '#lib/components/MemberCard.svelte';
  import TeamSetGrid from '#lib/components/TeamSetGrid.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    inferenceSource,
    regulationLabel,
    reportUrl,
    type Team,
  } from '#lib/catalog.js';
  import { createCurrentSetRegistry } from '#lib/current-set-registry.svelte.js';
  import { copiesFor } from '#lib/current-sets.js';
  import { reportTitle } from '#lib/source-labels.js';
  import { savedFormat, savedTeamHeading } from '#lib/team-collections.js';
  import { copyText } from '#lib/clipboard.js';
  import { notify } from '#lib/notifications.js';
  import { exportPaste, type SavedTeam } from '#lib/workbench.js';

  let {
    entry,
    match,
    disabled,
    onuse,
    onremove,
  }: {
    entry: SavedTeam;
    match: Team | undefined;
    disabled: boolean;
    onuse: () => void;
    onremove: () => void;
  } = $props();
  const heading = $derived(savedTeamHeading(entry));
  const currentSets = createCurrentSetRegistry();
  const scope = $derived({
    members: entry.members,
    format: savedFormat(entry),
  });
  let selectedIndex = $state<number | null>(null);
  let failedCopyText = $state('');
  const selectedMember = $derived(
    selectedIndex === null ? null : (entry.members[selectedIndex] ?? null)
  );

  async function copyTeam() {
    const text = exportPaste(entry.members);
    const copied = await copyText(text);
    failedCopyText = copied ? '' : text;
    if (copied) notify('Team text copied.');
  }

  function safeSourceUrl(value: string): boolean {
    try {
      return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }
</script>

<div
  class="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
>
  <div class="min-w-0 flex-1">
    <h1
      class="w-fit min-w-0 font-display text-title leading-tight font-bold tracking-tight wrap-anywhere sm:text-4xl"
    >
      {heading.title}
    </h1>
    {#if heading.context}<p class="provenance mt-1 wrap-anywhere">
        {heading.context}
      </p>{/if}
  </div>
  <div class="flex flex-wrap items-center gap-2">
    <Button variant="quiet" class="min-h-11" {disabled} onclick={onuse}>
      <Folder class="size-4" aria-hidden="true" />
      <span>Save</span>
    </Button>
    <Button
      variant="danger-quiet"
      size="icon-compact"
      class="min-h-11 min-w-11"
      aria-label="Remove from Wishlist"
      title="Remove from Wishlist"
      {disabled}
      onclick={onremove}
    >
      <Trash2 class="size-4" aria-hidden="true" />
    </Button>
  </div>
</div>

<section aria-label="Pokémon sets" class="mt-4">
  <div class="mb-2 flex justify-end">
    <Button variant="quiet" class="min-h-11" onclick={copyTeam}>
      <Copy aria-hidden="true" />Copy team text
    </Button>
  </div>
  {#if failedCopyText}
    <p role="alert" class="mb-2 text-sm text-error-content">
      Copy unavailable. Select and copy the team text below.
    </p>
    <label class="mb-3 block text-sm text-base-content/70">
      Team text to copy
      <textarea
        class="textarea mt-1.5 min-h-28 w-full font-mono text-xs"
        readonly
        onclick={(event) => event.currentTarget.select()}
        value={failedCopyText}></textarea>
    </label>
  {/if}
  <TeamSetGrid members={entry.members} format={scope.format}>
    {#snippet renderMember(index)}
      {@const member = entry.members[index]}
      <MemberCard {member} onopen={() => (selectedIndex = index)}>
        {#snippet actions()}
          {#if currentSets.sets}
            {@const count = copiesFor(currentSets.sets, member, scope).length}
            {@const label = `${count} in-game ${count === 1 ? 'set' : 'sets'} for ${member.pokemon}`}
            <span
              role="img"
              aria-label={label}
              title={label}
              class="col-start-2 flex h-9 items-center justify-center gap-1 text-base-content/70 max-md:h-10"
            >
              <Gamepad2 class="size-4" aria-hidden="true" />
              <span class="text-xs font-semibold tabular-nums">{count}</span>
            </span>
          {/if}
        {/snippet}
      </MemberCard>
    {/snippet}
  </TeamSetGrid>
</section>

<section aria-labelledby="original-evidence-heading" class="mt-10">
  <h2
    id="original-evidence-heading"
    class="border-b border-base-300 pb-2 text-heading font-extrabold"
  >
    Original evidence
  </h2>
  <div class="plate mt-4 space-y-3 px-4 py-3">
    <dl class="grid gap-3 sm:grid-cols-2">
      {#if entry.original.name !== entry.name}
        <div class="min-w-0">
          <dt class="term">Original name</dt>
          <dd class="wrap-anywhere">{entry.original.name}</dd>
        </div>
      {/if}
      <div>
        <dt class="term">Original regulation</dt>
        <dd>{regulationLabel(entry.original.regulation)}</dd>
      </div>
      {#if entry.original.creator}
        <div class="min-w-0">
          <dt class="term">Creator</dt>
          <dd class="wrap-anywhere">{entry.original.creator}</dd>
        </div>
      {/if}
      {#if entry.original.publishedAt}
        <div>
          <dt class="term">Published</dt>
          <dd>{entry.original.publishedAt}</dd>
        </div>
      {/if}
    </dl>
    {#if entry.original.regulationInference}
      <a
        class="inline-flex min-h-11 link items-center"
        href={entry.original.regulationInference.sourceUrl}
        target="_blank"
        rel="external noreferrer"
      >
        Regulation inferred from {inferenceSource(
          entry.original.regulationInference.method
        )} date
      </a>
    {/if}
    {#if entry.original.pasteUrl}
      <a
        class="inline-flex min-h-11 link items-center gap-1.5 wrap-anywhere"
        href={entry.original.pasteUrl}
        target="_blank"
        rel="external noreferrer"
      >
        <ExternalLink class="size-4" aria-hidden="true" />Open original paste
      </a>
    {/if}
    {#if entry.original.sheetIds?.length}
      <p class="provenance wrap-anywhere">
        Source sheet IDs: {entry.original.sheetIds.join(', ')}
      </p>
    {/if}
    {#if entry.original.replicaCode || entry.original.replicaStatus}
      <div>
        <p class="font-bold">Original replica code</p>
        {#if entry.original.replicaCode}<code
            class="font-mono text-sm wrap-anywhere select-all"
          >
            {entry.original.replicaCode}
          </code>{/if}
        {#if entry.original.replicaStatus}<p class="provenance">
            Source status: {entry.original.replicaStatus}
          </p>{/if}
        <p class="provenance">
          Enter under Replica Teams in the game. May stop working.
        </p>
      </div>
    {/if}
    {#if entry.original.reports?.length}
      <ul class="divide-y divide-base-300">
        {#each entry.original.reports as report, index (index)}
          {@const url = reportUrl(entry.original.id, report)}
          <li class="space-y-1 py-3 wrap-anywhere">
            <p class="font-bold">{reportTitle(report)}</p>
            {#if report.rank}<p>{report.rank}</p>{/if}
            {#if report.entrants}<p class="provenance">
                {report.entrants} players
              </p>{/if}
            {#if url}
              {#if safeSourceUrl(url)}
                <a
                  class="inline-flex min-h-11 link items-center"
                  href={url}
                  target="_blank"
                  rel="external noreferrer"
                >
                  Original source {index + 1}
                </a>
              {:else}
                <p class="provenance wrap-anywhere">{url}</p>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    {:else if entry.origin !== 'custom'}
      <p class="provenance">No original results were retained.</p>
    {/if}
    {#if entry.original.pasteNotes}<p
        class="provenance wrap-anywhere whitespace-pre-wrap"
      >
        {entry.original.pasteNotes}
      </p>{/if}
    {#if entry.original.pasteError}<p class="provenance wrap-anywhere">
        Some original published details could not be loaded. {entry.original
          .pasteError}
      </p>{/if}
    {#if match}
      <a
        class="inline-flex min-h-11 link items-center"
        href={resolve(`teams/${match.id}`)}
      >
        View catalog details
      </a>
    {/if}
  </div>
</section>

{#if selectedMember}
  <FullSetDialog
    member={selectedMember}
    {scope}
    onclose={() => (selectedIndex = null)}
  />
{/if}
