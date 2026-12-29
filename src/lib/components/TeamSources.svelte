<script lang="ts">
  import Copy from '@lucide/svelte/icons/copy';
  import { Button } from '#lib/components/ui/button/index.js';
  import { copyText } from '#lib/clipboard.js';
  import {
    evidence,
    evidenceGrade,
    inferenceSource,
    isPasteUrl,
    reportUrl,
  } from '#lib/catalog.js';
  import { reportTitle } from '#lib/source-labels.js';
  import type { SavedTeam } from '#lib/workbench.js';

  interface Props {
    team: SavedTeam;
    currentRegulation: string;
  }

  let { team, currentRegulation }: Props = $props();
  let copied = $state<boolean>();
  async function copyReplica() {
    copied = undefined;
    copied = await copyText(team.original.replicaCode ?? '');
  }
  const missingMetadata = $derived(
    team.origin !== 'custom' &&
      [
        'sheetIds',
        'creator',
        'publishedAt',
        'replicaCode',
        'replicaStatus',
        'reports',
        'pasteNotes',
      ].some(
        (key) => team.original[key as keyof typeof team.original] === undefined
      )
  );
  function safeUrl(value: string): boolean {
    try {
      return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }
</script>

{#if team.original.creator || team.original.publishedAt}
  <dl class="grid gap-3 sm:grid-cols-2">
    {#if team.original.creator}<div class="min-w-0">
        <dt class="term">Creator</dt>
        <dd class="wrap-anywhere">{team.original.creator}</dd>
      </div>{/if}
    {#if team.original.publishedAt}<div>
        <dt class="term">Published</dt>
        <dd>{team.original.publishedAt}</dd>
      </div>{/if}
  </dl>
{/if}
{#if team.original.regulationInference}<a
    class="hit-area inline-flex min-h-7 link items-center"
    href={team.original.regulationInference.sourceUrl}
    target="_blank"
    rel="external noreferrer"
  >
    Regulation inferred from {inferenceSource(
      team.original.regulationInference.method
    )} date
  </a>{/if}
{#if missingMetadata}<p class="provenance">
    Some original metadata was not retained when this team was saved.
  </p>{/if}
{#if team.original.reports?.length || team.origin !== 'custom'}
  <div class="min-w-0">
    <h3 class="term">Results & sources</h3>
    {#if team.original.reports?.length}
      <ul class="divide-y divide-base-300">
        {#each team.original.reports as report, index (index)}
          {@const result = evidence(
            report,
            team.original.regulation,
            currentRegulation
          )}
          {@const url = reportUrl(team.original.id, report)}
          <li class="space-y-1 py-3 wrap-anywhere">
            <p class="font-bold">{reportTitle(report)}</p>
            {#if !result.none}<p>
                <span class="stamp" data-grade={evidenceGrade(result.level)}>
                  {result.label}
                </span> <span class="provenance">{result.platform}</span>
              </p>{/if}
            {#if url}{#if safeUrl(url)}<a
                  class="hit-area inline-flex min-h-7 link items-center"
                  href={url}
                  target="_blank"
                  rel="external noreferrer"
                >
                  Original source {index + 1}
                </a>{:else}<p class="provenance">
                  {url}
                </p>{/if}{/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="provenance">No original results were retained.</p>
    {/if}
  </div>
{/if}
{#if team.original.pasteUrl}
  {#if isPasteUrl(team.original.pasteUrl)}<a
      class="hit-area inline-flex min-h-7 link items-center wrap-anywhere"
      href={team.original.pasteUrl}
      rel="external noreferrer"
      target="_blank"
    >
      Open original paste
    </a>{:else}<p class="provenance wrap-anywhere">
      Original paste: {team.original.pasteUrl}
    </p>{/if}
{/if}
{#if team.original.replicaCode || team.original.replicaStatus}
  <div>
    <h3 class="font-bold">Original replica code</h3>
    {#if team.original.replicaCode}<code
        class="font-mono text-sm wrap-anywhere select-all"
      >
        {team.original.replicaCode}
      </code>{/if}
    {#if team.original.replicaCode && team.original.replicaStatus === '✔'}
      <Button variant="quiet" size="compact" onclick={copyReplica}>
        <Copy aria-hidden="true" />Copy replica code
      </Button>
      <p role="status" class="provenance">
        {copied ? 'Replica code copied.' : ''}
      </p>
      {#if copied === false}
        <p role="alert" class="mb-2 text-sm text-error-content">
          Copy unavailable. Select the code above and copy it.
        </p>
      {/if}
    {/if}
    {#if team.original.replicaStatus}<p class="provenance">
        Source status: {team.original.replicaStatus}
      </p>{/if}
    <p class="provenance">
      Enter under Replica Teams in the game. Copies the original team, not your
      edits. May stop working.
    </p>
  </div>
{/if}
