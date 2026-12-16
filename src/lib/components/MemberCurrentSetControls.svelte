<script lang="ts">
  import { tick } from 'svelte';
  import { Popover } from 'bits-ui';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Layers from '@lucide/svelte/icons/layers';
  import Plus from '@lucide/svelte/icons/plus';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Save from '@lucide/svelte/icons/save';
  import type { Member } from '#lib/catalog.js';
  import CurrentSetSaveButton from '#lib/components/CurrentSetSaveButton.svelte';
  import MemberCard, {
    type EditableSetField,
  } from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import SetVpCost from '#lib/components/SetVpCost.svelte';
  import { activeSpreadSource } from '#lib/spread-provenance.js';

  let {
    teamId,
    baseline,
    members,
    memberIndex,
    disabled = false,
    editing = false,
    onedit,
    onrevert,
    revertDisabled = false,
    revertReason = '',
  }: {
    teamId: string;
    baseline: string;
    members: Member[];
    memberIndex: number;
    disabled?: boolean;
    editing?: boolean;
    onedit: (field: EditableSetField, moveIndex?: number) => void;
    onrevert: () => void;
    revertDisabled?: boolean;
    revertReason?: string;
  } = $props();
  const uid = $props.id();
  const member = $derived(members[memberIndex]);
  const spreadSource = $derived(activeSpreadSource(member));
  let record = $state<{
    save: (event: MouseEvent) => void;
    canRecord: () => boolean;
    saveAsNew: (event: MouseEvent) => void;
    canRecordNew: () => boolean;
    choose: () => void;
    copyChoice: () => { count: number; chosen: number };
  }>();
  const canRecord = $derived(record?.canRecord() ?? false);
  const canRecordNew = $derived(record?.canRecordNew() ?? false);
  const copies = $derived(record?.copyChoice() ?? { count: 0, chosen: 0 });
  const showActions = $derived(
    !revertDisabled || canRecord || !!spreadSource || !!revertReason
  );
  let actionsOpen = $state(false);
  let setButton = $state<HTMLButtonElement | null>(null);
  let returnToSet = false;

  function keepFocus(event: PointerEvent) {
    event.preventDefault();
  }

  function focusActionTrigger(event: MouseEvent) {
    (event.currentTarget as HTMLButtonElement).focus({ preventScroll: true });
  }

  function recordSet(event: MouseEvent) {
    returnToSet = true;
    record?.save(event);
    actionsOpen = false;
  }

  function revertSet() {
    returnToSet = true;
    actionsOpen = false;
    onrevert();
  }

  function recordNewSet(event: MouseEvent) {
    returnToSet = true;
    record?.saveAsNew(event);
    actionsOpen = false;
  }

  function restoreSetFocus(event: Event) {
    if (!returnToSet) return;
    event.preventDefault();
    void tick().then(() => {
      setButton?.focus({ preventScroll: true });
      returnToSet = false;
    });
  }
</script>

<MemberCard
  {member}
  disabled={disabled || editing}
  onedit={(field, moveIndex) => onedit(field, moveIndex)}
  bind:openButton={setButton}
>
  {#snippet actions()}
    {#if copies.count > 1}
      <Button
        variant="quiet"
        size="icon-compact"
        class="size-9 p-0 max-md:size-10 {copies.chosen
          ? ''
          : 'text-primary hover:text-primary'}"
        aria-label={copies.chosen
          ? `In-game set ${copies.chosen} of ${copies.count} for ${member.pokemon}`
          : `Choose in-game set for ${member.pokemon}`}
        title="In-game set"
        disabled={disabled || editing}
        onpointerdown={keepFocus}
        onclick={() => record?.choose()}
      >
        <Layers class="size-4" aria-hidden="true" />
      </Button>
    {/if}
    {#if showActions}
      <Popover.Root bind:open={actionsOpen}>
        <Popover.Trigger onclick={focusActionTrigger}>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="quiet"
              size="icon-compact"
              class="size-9 shrink-0 p-0 max-md:size-10"
              aria-label={`More actions for ${member.pokemon}`}
              data-preserve-team-name
            >
              <Ellipsis class="size-4" aria-hidden="true" />
            </Button>
          {/snippet}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            role="dialog"
            aria-label={`More actions for ${member.pokemon}`}
            data-preserve-team-name
            align="end"
            sideOffset={8}
            trapFocus={false}
            onCloseAutoFocus={restoreSetFocus}
            class="popover-motion surface z-50 flex max-h-[calc(100dvh-1rem)] w-64 max-w-[calc(100vw-1rem)] min-w-0 flex-col gap-1 overflow-y-auto overscroll-contain p-2 text-base-content shadow-lg"
          >
            <SetVpCost {member} class="min-w-0 px-1 wrap-anywhere" />
            {#if canRecord}
              <Button
                variant="quiet"
                class="h-auto min-h-11 w-full justify-start text-start whitespace-normal"
                disabled={disabled || editing}
                aria-label={`Record in-game set for ${member.pokemon}`}
                onpointerdown={keepFocus}
                onclick={recordSet}
              >
                <Save class="size-4" aria-hidden="true" />
                <span>Record in-game set</span>
              </Button>
            {/if}
            {#if canRecordNew}
              <Button
                variant="quiet"
                class="h-auto min-h-11 w-full justify-start text-start whitespace-normal"
                disabled={disabled || editing}
                aria-label={`Record as a new in-game set for ${member.pokemon}`}
                onpointerdown={keepFocus}
                onclick={recordNewSet}
              >
                <Plus class="size-4" aria-hidden="true" />
                <span>Record as a new in-game set</span>
              </Button>
            {/if}
            {#if !revertDisabled}
              <Button
                variant="quiet"
                class="h-auto min-h-11 w-full justify-start text-start whitespace-normal"
                disabled={disabled || editing}
                aria-label={`Revert changes for ${member.pokemon}`}
                aria-describedby={`revert-hint-${uid}`}
                onclick={revertSet}
              >
                <RotateCcw class="size-4" aria-hidden="true" />
                <span class="grid min-w-0">
                  <span>Revert changes</span>
                  <span id={`revert-hint-${uid}`} class="provenance">
                    Back to how this set was when you opened this team.
                  </span>
                </span>
              </Button>
            {/if}
            {#if revertReason}
              <p class="provenance min-w-0 wrap-anywhere">{revertReason}</p>
            {/if}
            {#if spreadSource}
              <a
                class="inline-flex min-h-11 min-w-0 link items-center text-sm leading-[1.4] wrap-anywhere"
                href={spreadSource.pasteUrl}
                target="_blank"
                rel="external noreferrer"
              >
                {spreadSource.borrowedNature
                  ? 'EVs and Nature from linked creator paste'
                  : 'EVs from linked creator paste'}
              </a>
              {#each spreadSource.videoUrls as videoUrl, index (videoUrl)}
                <a
                  class="inline-flex min-h-11 min-w-0 link items-center text-sm leading-[1.4] wrap-anywhere"
                  href={videoUrl}
                  target="_blank"
                  rel="external noreferrer"
                  aria-label={`Video provenance ${index + 1} for ${member.pokemon}'s linked creator paste`}
                >
                  Video provenance {index + 1}
                </a>
              {/each}
            {/if}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    {/if}
  {/snippet}
</MemberCard>
<div class="record-status">
  <CurrentSetSaveButton
    bind:this={record}
    {teamId}
    {baseline}
    {memberIndex}
    pokemon={member.pokemon}
    {disabled}
    {members}
  />
</div>

<style>
  .record-status :global(p[role='alert']:not(.sr-only)) {
    padding: 0.5rem;
    border: 1px solid var(--color-base-300);
    border-radius: var(--radius-field);
    background: var(--color-base-100);
    overflow-wrap: anywhere;
  }
</style>
