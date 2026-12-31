<script lang="ts">
  import type { Snippet } from 'svelte';
  import { DropdownMenu } from 'bits-ui';
  import { resolve } from '$app/paths';
  import type { ResolvedPathname } from '$app/types';
  import Copy from '@lucide/svelte/icons/copy';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Folder from '@lucide/svelte/icons/folder';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import BackBar from '#lib/components/BackBar.svelte';
  import FullSetDialog from '#lib/components/FullSetDialog.svelte';
  import MemberCurrentSetControls from '#lib/components/MemberCurrentSetControls.svelte';
  import MoreActions from '#lib/components/MoreActions.svelte';
  import TeamSetGrid from '#lib/components/TeamSetGrid.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    inferenceSource,
    regulationLabel,
    reportUrl,
    type Team,
  } from '#lib/catalog.js';
  import { reportTitle } from '#lib/source-labels.js';
  import { savedFormat, savedTeamHeading } from '#lib/team-collections.js';
  import { canonicalSnapshot } from '#lib/team-history.js';
  import { copyText } from '#lib/clipboard.js';
  import { notify } from '#lib/notifications.js';
  import { exportPaste, type SavedTeam } from '#lib/workbench.js';

  let {
    entry,
    match,
    disabled,
    backHref,
    notices,
    onuse,
    onremove,
  }: {
    entry: SavedTeam;
    match: Team | undefined;
    disabled: boolean;
    backHref: ResolvedPathname;
    notices: Snippet;
    onuse: () => void;
    onremove: () => void;
  } = $props();
  const heading = $derived(savedTeamHeading(entry));
  const baseline = $derived(
    canonicalSnapshot({ name: entry.name, members: entry.members })
  );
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
    notify(
      copied
        ? 'Team text copied.'
        : 'Copy unavailable. Select and copy the team text at the top of the page.'
    );
  }

  function safeSourceUrl(value: string): boolean {
    try {
      return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }
</script>

<BackBar href={backHref} label="Wishlist">
  <Button variant="quiet" size="stacked" {disabled} onclick={onuse}>
    <Folder class="size-4" aria-hidden="true" />
    <span>Save</span>
  </Button>
  <MoreActions>
    <DropdownMenu.Item class="option-row" onSelect={copyTeam}>
      <Copy class="size-4" aria-hidden="true" />
      Copy team text
    </DropdownMenu.Item>
    <DropdownMenu.Item
      class="option-row text-error-content"
      {disabled}
      onSelect={onremove}
    >
      <Trash2 class="size-4" aria-hidden="true" />
      Remove from Wishlist
    </DropdownMenu.Item>
  </MoreActions>
</BackBar>
{@render notices()}
<div class="mt-3 min-w-0">
  <h1
    class="font-display text-xl leading-tight font-bold tracking-tight wrap-anywhere"
  >
    {heading.title}
  </h1>
  {#if heading.context}<p class="provenance wrap-anywhere">
      {heading.context}
    </p>{/if}
</div>

<section aria-label="Pokémon sets" class="mt-3">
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
      <MemberCurrentSetControls
        teamId={entry.id}
        {baseline}
        members={entry.members}
        format={scope.format}
        memberIndex={index}
        {disabled}
        onopen={() => (selectedIndex = index)}
      />
    {/snippet}
  </TeamSetGrid>
</section>

<section aria-labelledby="original-evidence-heading" class="mt-6">
  <h2
    id="original-evidence-heading"
    class="border-b border-base-300 pb-2 text-heading font-extrabold"
  >
    Original evidence
  </h2>
  <div class="plate mt-3 space-y-3 px-4 py-3">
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
        class="hit-area inline-flex min-h-7 link items-center"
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
        class="hit-area inline-flex min-h-7 link items-center gap-1.5 wrap-anywhere"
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
          {const url = $derived(reportUrl(entry.original.id, report))}
          <li class="space-y-1 py-3 wrap-anywhere">
            <p class="font-bold">{reportTitle(report)}</p>
            {#if report.rank}<p>{report.rank}</p>{/if}
            {#if report.entrants}<p class="provenance">
                {report.entrants} players
              </p>{/if}
            {#if url}
              {#if safeSourceUrl(url)}
                <a
                  class="hit-area inline-flex min-h-7 link items-center"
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
        class="hit-area inline-flex min-h-7 link items-center"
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
