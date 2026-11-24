<script lang="ts">
  import Save from '@lucide/svelte/icons/save';
  import { resolve } from '$app/paths';
  import { tick } from 'svelte';
  import { lockBodyScroll } from '#lib/dialog-scroll-lock.js';
  import { dialogOut } from '#lib/motion.js';
  import { browsePokemon, type Member } from '#lib/catalog.js';
  import { notify } from '#lib/notifications.js';
  import { readCopyCounts } from '#lib/copy-counts.js';
  import {
    copiesOf,
    currentSetsChangedEvent,
    currentSetsSnapshot,
    currentSetsWouldChange,
    prepareCurrentSets,
    readCurrentSets,
    saveCurrentSets,
    type CurrentSetSavePlan,
  } from '#lib/current-sets.js';
  import {
    createCurrentSetRegistry,
    currentSetOwnerMatches,
  } from '#lib/current-set-registry.svelte.js';
  import { liveSavedTeam } from '#lib/team-collections.js';
  import { canonicalSnapshot } from '#lib/team-history.js';
  import { pushNow } from '#lib/sync.svelte.js';
  import { formatVp, setVpCost } from '#lib/vp-cost.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import MemberCard from '#lib/components/MemberCard.svelte';

  interface Props {
    teamId: string;
    baseline: string;
    members: Member[];
    pokemon?: string;
    memberIndex?: number;
    disabled?: boolean;
    reminder?: boolean;
  }

  let {
    teamId,
    baseline,
    members,
    pokemon,
    memberIndex,
    disabled = false,
    reminder = false,
  }: Props = $props();
  const uid = $props.id();
  let alertMessage = $state('');
  let pendingPlan = $state.raw<CurrentSetSavePlan | null>(null);
  let choices = $state<Record<string, string>>({});
  let dialogTrigger: HTMLButtonElement | null = null;
  let dialogTriggerWasFocused = false;
  let dialogTitle = $state<HTMLHeadingElement | null>(null);
  let saving = false;
  const registry = createCurrentSetRegistry();

  const teamError =
    'This team changed elsewhere. Reopen the team before recording its in-game sets.';
  const readErrorPrefix = 'In-game sets could not be read.';
  const raceError =
    'In-game sets changed while confirming. Try recording again.';

  export function canRecord(): boolean {
    if (disabled || registry.sets === null) return false;
    if (memberIndex !== undefined) {
      const member = members[memberIndex];
      return !!member && currentSetsWouldChange(registry.sets, [member]);
    }
    return currentSetsWouldChange(registry.sets, members);
  }

  function hasNewIncoming(plan: CurrentSetSavePlan): boolean {
    return plan.incoming.some(
      ({ member }) => !copiesOf(plan.current, member.pokemon).length
    );
  }

  function choose(id: string, target: string) {
    choices = { ...choices, [id]: target };
  }

  function keepRecorded(id: string) {
    choices = Object.fromEntries(
      Object.entries(choices).filter(([key]) => key !== id)
    );
  }

  function liveTeam() {
    const latest = liveSavedTeam(localStorage, teamId);
    if (
      !latest ||
      canonicalSnapshot({ name: latest.name, members: latest.members }) !==
        baseline ||
      (memberIndex !== undefined &&
        (!Number.isInteger(memberIndex) || !latest.members[memberIndex]))
    ) {
      alertMessage = teamError;
      return null;
    }
    return latest;
  }

  function keepFocus(event: PointerEvent) {
    event.preventDefault();
  }

  function focusFallback(): HTMLElement | null {
    if (memberIndex !== undefined)
      return (
        document
          .getElementById(`pokemon-slot-${memberIndex}`)
          ?.querySelector<HTMLElement>('[data-set-field="set"]') ?? null
      );
    return document.querySelector<HTMLElement>('[data-team-action="copy"]');
  }

  function restoreFocus(trigger: HTMLButtonElement, wasFocused: boolean) {
    if (!wasFocused) return;
    void tick().then(() => {
      if (trigger.isConnected) return;
      if (
        document.activeElement !== trigger &&
        document.activeElement !== document.body &&
        document.activeElement !== document.documentElement
      )
        return;
      focusFallback()?.focus({ preventScroll: true });
    });
  }

  function openDialog(node: HTMLDialogElement) {
    const restoreScroll = lockBodyScroll();
    const opener = dialogTrigger;
    const restoreOpenerFocus = dialogTriggerWasFocused;
    node.showModal();
    void tick().then(() => dialogTitle?.focus());
    return {
      destroy() {
        if (node.open) node.close();
        restoreScroll();
        pendingPlan = null;
        choices = {};
        dialogTrigger = null;
        dialogTriggerWasFocused = false;
        void tick().then(() => {
          const active = document.activeElement;
          const focusIsUnclaimed =
            active === opener ||
            active === document.body ||
            active === document.documentElement;
          if (opener?.isConnected) {
            if (restoreOpenerFocus && (active === opener || focusIsUnclaimed))
              opener.focus();
          } else if (restoreOpenerFocus && focusIsUnclaimed) {
            focusFallback()?.focus({ preventScroll: true });
          }
        });
      },
    };
  }

  function clearPending() {
    pendingPlan = null;
    choices = {};
  }

  function handleDialogCancel(event: Event) {
    event.preventDefault();
    clearPending();
  }

  function reportError(caught: unknown) {
    const detail = caught instanceof Error ? caught.message : String(caught);
    alertMessage =
      detail.startsWith(readErrorPrefix) || detail === raceError
        ? detail
        : `Could not record in-game sets. Your recorded sets were not changed. ${detail}`;
  }

  function record(
    plan: CurrentSetSavePlan,
    targets: ReadonlyMap<string, string>,
    checklist: boolean,
    trigger?: HTMLButtonElement,
    triggerWasFocused = false
  ) {
    if (saving) return;
    saving = true;
    try {
      if (!currentSetOwnerMatches()) {
        registry.refresh();
        alertMessage = registry.error;
        return;
      }
      if (!liveTeam()) return;
      const before = currentSetsSnapshot(readCurrentSets(localStorage));
      if (disabled) {
        alertMessage = teamError;
        return;
      }
      const result = saveCurrentSets(localStorage, plan, targets);
      const changed = before !== currentSetsSnapshot(result);
      const skippedConflict = plan.conflicts.some(({ id }) => !targets.has(id));
      if (checklist && !changed) {
        notify('No in-game sets changed.');
      } else if (checklist && skippedConflict) {
        notify(
          'Recorded in-game sets on this device. Kept unselected Pokémon sets.'
        );
      } else if (memberIndex === undefined) {
        notify("Recorded this team's in-game sets on this device.");
      } else {
        const incoming = plan.incoming[0];
        if (!incoming) throw new Error('Nothing to record.');
        notify(
          `Recorded the in-game ${browsePokemon(pokemon ?? incoming.member.pokemon)} set on this device.`
        );
      }
      if (changed) {
        void pushNow();
        window.dispatchEvent(new Event(currentSetsChangedEvent));
      } else {
        registry.refresh();
      }
    } catch (caught) {
      registry.refresh();
      reportError(caught);
    } finally {
      saving = false;
      if (trigger) restoreFocus(trigger, triggerWasFocused);
    }
  }

  function recordPending() {
    const plan = pendingPlan;
    if (
      !plan ||
      saving ||
      (!Object.keys(choices).length && !hasNewIncoming(plan))
    )
      return;
    alertMessage = '';
    try {
      record(plan, new Map(Object.entries(choices)), memberIndex === undefined);
    } finally {
      const error = alertMessage;
      clearPending();
      if (error) {
        alertMessage = '';
        void tick().then(() => (alertMessage = error));
      }
    }
  }

  export function save(event: MouseEvent): void {
    alertMessage = '';
    if (saving || pendingPlan || disabled) return;
    const trigger = event.currentTarget as HTMLButtonElement;
    const triggerWasFocused = document.activeElement === trigger;
    try {
      if (!currentSetOwnerMatches()) {
        registry.refresh();
        alertMessage = registry.error;
        return;
      }
      const latest = liveTeam();
      if (!latest) return;
      const member =
        memberIndex === undefined ? undefined : latest.members[memberIndex];
      if (memberIndex !== undefined && !member)
        throw new Error('This Pokémon is no longer on the team.');
      const selectedMembers: Member[] = member ? [member] : latest.members;
      const plan = prepareCurrentSets(
        localStorage,
        selectedMembers,
        readCopyCounts(localStorage) ?? []
      );
      if (!plan.conflicts.length && !hasNewIncoming(plan)) {
        registry.refresh();
        notify('No in-game sets changed.');
        restoreFocus(trigger, triggerWasFocused);
        return;
      }
      if (plan.conflicts.length > 0) {
        dialogTrigger = trigger;
        dialogTriggerWasFocused = triggerWasFocused;
        const [only] = plan.conflicts;
        choices =
          memberIndex !== undefined &&
          plan.conflicts.length === 1 &&
          only.copies.length === 1 &&
          only.addId === null
            ? { [only.id]: only.copies[0].id }
            : {};
        pendingPlan = plan;
        return;
      }
      record(plan, new Map(), false, trigger, triggerWasFocused);
    } catch (caught) {
      registry.refresh();
      reportError(caught);
    }
  }
</script>

<div class={memberIndex === undefined ? 'contents' : 'px-2.5'}>
  {#if memberIndex === undefined && canRecord()}
    {#if reminder}<p class="provenance">
        In-game sets differ from this team. Record them to keep VP estimates
        accurate.
      </p>{/if}
    <Button
      variant="quiet"
      {disabled}
      aria-describedby={`in-game-sets-description-${uid}`}
      onpointerdown={keepFocus}
      onclick={save}
    >
      <Save class="size-4" aria-hidden="true" />
      Record all in-game sets
    </Button>
    <p
      id={`in-game-sets-description-${uid}`}
      class={reminder ? 'sr-only' : 'provenance order-2 basis-full'}
    >
      Keeps VP estimates accurate. Doesn't change your game.
    </p>
  {/if}
  <p
    role="alert"
    class="mt-2 text-sm {registry.error || alertMessage
      ? ''
      : 'sr-only'} {memberIndex === undefined ? 'order-last basis-full' : ''}"
    style="color: var(--color-error-content)"
  >
    {registry.error || alertMessage}
  </p>
  {#if pendingPlan}
    <dialog
      use:openDialog
      out:dialogOut
      oncancel={handleDialogCancel}
      aria-labelledby={`current-set-save-title-${uid}`}
      aria-describedby={`current-set-save-description-${uid}`}
      class="dialog-motion fixed inset-0 z-50 m-auto flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 p-0 text-base-content shadow-xl"
    >
      <header class="shrink-0 border-b border-base-300 p-5">
        <h2
          bind:this={dialogTitle}
          id={`current-set-save-title-${uid}`}
          tabindex="-1"
          class="font-display text-lg font-semibold tracking-tight"
        >
          {memberIndex === undefined
            ? 'Choose in-game sets to replace'
            : `Record in-game ${browsePokemon(pokemon ?? pendingPlan.incoming[0].member.pokemon)} set`}
        </h2>
        <p id={`current-set-save-description-${uid}`} class="provenance mt-2">
          {memberIndex === undefined
            ? 'Choose what to do for each Pokémon. Any new Pokémon sets will also be recorded. This doesn’t change anything in Pokémon Champions.'
            : 'Choose which recorded set this replaces. This doesn’t change anything in Pokémon Champions.'}
        </p>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3">
        <div class="space-y-5">
          {#each pendingPlan.conflicts as conflict (conflict.id)}
            {@const name = browsePokemon(conflict.member.pokemon)}
            {@const radioName = `record-target-${uid}-${conflict.id}`}
            {@const plural = conflict.copies.length > 1}
            <fieldset class="space-y-3">
              <legend class="term">{name}</legend>
              <div
                class="grid min-w-0 [grid-template-columns:repeat(auto-fit,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
              >
                <div class="space-y-1">
                  <p class="provenance">This team’s set</p>
                  <MemberCard member={conflict.member} />
                </div>
                {#each conflict.copies as copy, index (copy.id)}
                  <div class="space-y-1">
                    <p class="provenance">
                      {plural ? `Recorded set ${index + 1}` : 'Recorded set'}
                    </p>
                    <MemberCard member={copy.member} />
                  </div>
                {/each}
              </div>
              <div class="space-y-1">
                {#if memberIndex === undefined}
                  <label
                    class="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-base-200"
                  >
                    <input
                      type="radio"
                      name={radioName}
                      class="size-5 accent-primary"
                      checked={choices[conflict.id] === undefined}
                      onchange={() => keepRecorded(conflict.id)}
                    />
                    <span>
                      {plural ? 'Keep recorded sets' : 'Keep recorded set'}
                    </span>
                  </label>
                {/if}
                {#each conflict.copies as copy, index (copy.id)}
                  {@const label = plural
                    ? `Recorded set ${index + 1}`
                    : 'Recorded set'}
                  <label
                    class="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-base-200"
                  >
                    <input
                      type="radio"
                      name={radioName}
                      class="size-5 accent-primary"
                      checked={choices[conflict.id] === copy.id}
                      onchange={() => choose(conflict.id, copy.id)}
                    />
                    <span>
                      Replace {label.toLowerCase()} · {formatVp(
                        setVpCost(copy.member, conflict.member).vp
                      )} of changes
                    </span>
                  </label>
                {/each}
                {#if conflict.addId}
                  {@const addId = conflict.addId}
                  <label
                    class="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-base-200"
                  >
                    <input
                      type="radio"
                      name={radioName}
                      class="size-5 accent-primary"
                      checked={choices[conflict.id] === addId}
                      onchange={() => choose(conflict.id, addId)}
                    />
                    <span>Record as another copy</span>
                  </label>
                {:else}
                  <p class="provenance">
                    Own another {name}? Set copies owned in
                    <a class="link" href={resolve('in-game-sets')}
                      >In-game sets</a
                    >.
                  </p>
                {/if}
              </div>
            </fieldset>
          {/each}
        </div>
      </div>
      <footer
        class="flex shrink-0 justify-end gap-3 border-t border-base-300 p-4 sm:p-5"
      >
        <Button type="button" variant="quiet" onclick={clearPending}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!Object.keys(choices).length &&
            !hasNewIncoming(pendingPlan)}
          onclick={recordPending}
        >
          <Save class="size-4" aria-hidden="true" />
          {memberIndex === undefined ? 'Record sets' : 'Record set'}
        </Button>
      </footer>
    </dialog>
  {/if}
</div>
