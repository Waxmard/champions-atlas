<script lang="ts">
  import { resolve } from '$app/paths';
  import Save from '@lucide/svelte/icons/save';
  import { tick } from 'svelte';
  import Modal from '#lib/components/Modal.svelte';
  import { browsePokemon, type Member } from '#lib/catalog.js';
  import { notify } from '#lib/notifications.js';
  import {
    copiesOf,
    currentSetsSnapshot,
    currentSetsWouldChange,
    prepareCurrentSets,
    readCurrentSets,
    rememberedTargets,
    saveCurrentSets,
    singleCopyTargets,
    type CurrentSetSavePlan,
  } from '#lib/current-sets.js';
  import {
    announceCurrentSetsChanged,
    createCurrentSetRegistry,
    currentSetOwnerMatches,
    rememberCopies,
  } from '#lib/current-set-registry.svelte.js';
  import { liveSavedTeam } from '#lib/team-collections.js';
  import { teamStore } from '#lib/team-db.js';
  import { canonicalSnapshot } from '#lib/team-history.js';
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
  }

  let {
    teamId,
    baseline,
    members,
    pokemon,
    memberIndex,
    disabled = false,
  }: Props = $props();
  const uid = $props.id();
  let alertMessage = $state('');
  let pendingPlan = $state.raw<CurrentSetSavePlan | null>(null);
  let choices = $state<Record<string, string>>({});
  let dialogTrigger: HTMLButtonElement | null = null;
  let dialogTriggerWasFocused = false;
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
    const latest = liveSavedTeam(teamStore, teamId);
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

  function clearPending() {
    pendingPlan = null;
    choices = {};
  }

  function restoreFocusFallback(node: HTMLElement) {
    const opener = dialogTrigger;
    const wasFocused = dialogTriggerWasFocused;
    return {
      destroy() {
        dialogTrigger = null;
        dialogTriggerWasFocused = false;
        void tick().then(() => {
          const active = node.ownerDocument.activeElement;
          if (
            wasFocused &&
            !opener?.isConnected &&
            (active === document.body || active === document.documentElement)
          )
            focusFallback()?.focus({ preventScroll: true });
        });
      },
    };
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
      rememberCopies(teamId, result);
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
        announceCurrentSetsChanged();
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
    if (!plan || saving || !Object.keys(choices).length) return;
    alertMessage = '';
    try {
      record(
        plan,
        new Map([...singleCopyTargets(plan), ...Object.entries(choices)]),
        memberIndex === undefined
      );
    } finally {
      const error = alertMessage;
      clearPending();
      if (error) {
        alertMessage = '';
        void tick().then(() => (alertMessage = error));
      }
    }
  }

  export function save(
    event?: MouseEvent,
    quiet = false,
    remembered = false
  ): void {
    alertMessage = '';
    if (saving || pendingPlan || disabled) return;
    const trigger = event?.currentTarget as HTMLButtonElement | undefined;
    const triggerWasFocused = !!trigger && document.activeElement === trigger;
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
      const plan = prepareCurrentSets(localStorage, selectedMembers);
      if (!plan.conflicts.length && !hasNewIncoming(plan)) {
        rememberCopies(teamId, plan.current);
        registry.refresh();
        if (!quiet) notify('No in-game sets changed.');
        if (trigger) restoreFocus(trigger, triggerWasFocused);
        return;
      }
      const auto = remembered
        ? rememberedTargets(plan, latest.recordedCopies)
        : singleCopyTargets(plan);
      const several = plan.conflicts.some(
        ({ id, copies }) => copies.length > 1 && !auto.has(id)
      );
      if (!several) {
        record(plan, auto, false, trigger, triggerWasFocused);
        return;
      }
      if (auto.size || hasNewIncoming(plan)) {
        record(plan, auto, false);
        if (alertMessage) return;
      }
      dialogTrigger = trigger ?? null;
      dialogTriggerWasFocused = triggerWasFocused;
      choices = {};
      pendingPlan = prepareCurrentSets(localStorage, selectedMembers);
    } catch (caught) {
      registry.refresh();
      reportError(caught);
    }
  }
</script>

<div class={memberIndex === undefined ? 'contents' : 'px-2.5'}>
  {#if memberIndex === undefined && canRecord()}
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
      class="provenance order-2 basis-full"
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
    <Modal
      title={memberIndex === undefined
        ? 'Choose in-game sets to replace'
        : `Record in-game ${browsePokemon(pokemon ?? pendingPlan.incoming[0].member.pokemon)} set`}
      onclose={clearPending}
    >
      <p class="provenance">
        {memberIndex === undefined
          ? 'Choose which recorded set each Pokémon replaces. This doesn’t change anything in Pokémon Champions.'
          : 'Choose which recorded set this replaces. This doesn’t change anything in Pokémon Champions.'}
      </p>
      <a
        class="mt-2 mb-3 inline-flex min-h-11 min-w-0 link items-center text-sm wrap-anywhere"
        href={resolve('in-game-sets')}
      >
        View in-game sets
      </a>
      <div use:restoreFocusFallback class="space-y-5">
        {#each pendingPlan.conflicts.filter(({ copies }) => copies.length > 1) as conflict (conflict.id)}
          {@const name = browsePokemon(conflict.member.pokemon)}
          {@const radioName = `record-target-${uid}-${conflict.id}`}
          <fieldset class="space-y-3">
            <legend class="term">{name}</legend>
            <div
              class="grid min-w-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
            >
              <div class="space-y-1">
                <p class="provenance">This team’s set</p>
                <MemberCard member={conflict.member} />
              </div>
              {#each conflict.copies as copy, index (copy.id)}
                <div class="space-y-1">
                  <p class="provenance">
                    {`Recorded set ${index + 1}`}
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
                  <span> Keep recorded sets </span>
                </label>
              {/if}
              {#each conflict.copies as copy, index (copy.id)}
                {@const label = `Recorded set ${index + 1}`}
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
            </div>
          </fieldset>
        {/each}
      </div>
      {#snippet actions()}
        <Button
          type="button"
          variant="quiet"
          class="me-auto"
          onclick={clearPending}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!Object.keys(choices).length}
          onclick={recordPending}
        >
          <Save class="size-4" aria-hidden="true" />
          {memberIndex === undefined ? 'Record sets' : 'Record set'}
        </Button>
      {/snippet}
    </Modal>
  {/if}
</div>
