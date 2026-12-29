<script lang="ts">
  import { tick } from 'svelte';
  import { Popover } from 'bits-ui';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
  import Plus from '@lucide/svelte/icons/plus';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import Save from '@lucide/svelte/icons/save';
  import type { Member } from '#lib/catalog.js';
  import CurrentSetRecorder from '#lib/components/CurrentSetRecorder.svelte';
  import MemberCard, {
    type EditableSetField,
  } from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import SetVpCost from '#lib/components/SetVpCost.svelte';
  import { activeSpreadSource } from '#lib/spread-provenance.js';
  import type { BattleFormat } from '#lib/battle-format.js';

  let {
    teamId,
    baseline,
    members,
    format,
    memberIndex,
    disabled = false,
    editing = false,
    onopen,
    onedit,
    onrevert,
    revertDisabled = false,
    revertReason = '',
  }: {
    teamId: string;
    baseline: string;
    members: Member[];
    format: BattleFormat;
    memberIndex: number;
    disabled?: boolean;
    editing?: boolean;
    onopen?: () => void;
    onedit?: (field: EditableSetField, moveIndex?: number) => void;
    onrevert?: () => void;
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
    copyChoice: () => { count: number; chosen: number } | null;
  }>();
  const canRecord = $derived(record?.canRecord() ?? false);
  const canRecordNew = $derived(record?.canRecordNew() ?? false);
  const choice = $derived(record?.copyChoice() ?? null);
  const copies = $derived(choice ?? { count: 0, chosen: 0 });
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
    onrevert?.();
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
  {onopen}
  {onedit}
  bind:openButton={setButton}
>
  {#snippet actions()}
    <Button
      variant="quiet"
      class="col-start-2 h-9 w-full min-w-0 gap-1 p-0 max-md:h-10 max-md:min-h-10 {copies.count >
        1 && !copies.chosen
        ? 'text-primary hover:text-primary'
        : ''}"
      aria-label={copies.count === 0
        ? `No in-game sets for ${member.pokemon}`
        : copies.count === 1
          ? `In-game set for ${member.pokemon}`
          : copies.chosen
            ? `In-game set ${copies.chosen} of ${copies.count} for ${member.pokemon}`
            : `Choose in-game set for ${member.pokemon}`}
      title="In-game set"
      disabled={disabled || editing}
      onpointerdown={keepFocus}
      onclick={() => record?.choose()}
    >
      <Gamepad2 class="size-4" aria-hidden="true" />
      {#if choice}
        <span class="text-xs font-semibold tabular-nums" aria-hidden="true">
          {choice.count}
        </span>
      {/if}
    </Button>
    {#if onedit}
      <Popover.Root bind:open={actionsOpen}>
        <Popover.Trigger onclick={focusActionTrigger}>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="quiet"
              class="col-start-3 h-9 w-full min-w-0 justify-end p-0 px-1 max-md:h-10 max-md:min-h-10"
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
            <SetVpCost
              {member}
              scope={{ members, format }}
              class="min-w-0 px-1 wrap-anywhere"
            />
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
                aria-label={`Add new in-game set for ${member.pokemon}`}
                onpointerdown={keepFocus}
                onclick={recordNewSet}
              >
                <Plus class="size-4" aria-hidden="true" />
                <span>Add new in-game set</span>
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
            <p class="provenance hidden px-1 only:block">
              In-game sets could not be read.
            </p>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    {/if}
  {/snippet}
</MemberCard>
<div class="record-status">
  <CurrentSetRecorder
    bind:this={record}
    {teamId}
    {baseline}
    {memberIndex}
    pokemon={member.pokemon}
    {disabled}
    {members}
    {format}
  />
</div>

<style>
  .record-status > :global(div > p[role='alert']:not(.sr-only)) {
    padding: 0.5rem;
    border: 1px solid var(--color-base-300);
    border-radius: var(--radius-field);
    background: var(--color-base-100);
    overflow-wrap: anywhere;
  }
</style>
