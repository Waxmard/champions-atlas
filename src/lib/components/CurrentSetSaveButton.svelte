<script lang="ts">
  import { resolve } from '$app/paths';
  import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
  import Save from '@lucide/svelte/icons/save';
  import { tick } from 'svelte';
  import Modal from '#lib/components/Modal.svelte';
  import type { Member } from '#lib/catalog.js';
  import { browsePokemon } from '#lib/pokemon-names.js';
  import { notify } from '#lib/notifications.js';
  import {
    autoTargets,
    copiesOf,
    currentSetsSnapshot,
    currentSetsWouldChange,
    matchingCopy,
    prepareCurrentSets,
    readCurrentSets,
    saveCurrentSets,
    type CurrentSetSavePlan,
  } from '#lib/current-sets.js';
  import {
    announceCurrentSetsChanged,
    createCurrentSetRegistry,
    currentSetOwnerMatches,
    rememberCopies,
    severalSetsNotice,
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
  let choice = $state('');
  let inUse = $state('');
  let dialogTrigger: HTMLButtonElement | null = null;
  let dialogTriggerWasFocused = false;
  let saving = false;
  const registry = createCurrentSetRegistry();
  const copyCount = $derived(
    memberIndex === undefined || !registry.sets || !members[memberIndex]
      ? 0
      : copiesOf(registry.sets, members[memberIndex].pokemon).length
  );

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
    choice = '';
    inUse = '';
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
      rememberCopies(teamId, result, Object.fromEntries(targets));
      const changed = before !== currentSetsSnapshot(result);
      const skipped = plan.conflicts.filter(
        ({ id }) => !targets.has(id)
      ).length;
      if (skipped) {
        notify(severalSetsNotice(skipped));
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
    if (!plan || saving || !choice || choice === inUse) return;
    alertMessage = '';
    try {
      record(plan, new Map([[plan.conflicts[0].id, choice]]));
    } finally {
      const error = alertMessage;
      clearPending();
      if (error) {
        alertMessage = '';
        void tick().then(() => (alertMessage = error));
      }
    }
  }

  export function save(event?: MouseEvent, quiet = false, ask = false): void {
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
      const plan = prepareCurrentSets(localStorage, selectedMembers, ask);
      if (!plan.conflicts.length && !hasNewIncoming(plan)) {
        rememberCopies(teamId, plan.current);
        registry.refresh();
        if (!quiet) notify('No in-game sets changed.');
        if (trigger) restoreFocus(trigger, triggerWasFocused);
        return;
      }
      const auto = autoTargets(plan, latest.recordedCopies);
      const conflict =
        memberIndex === undefined
          ? undefined
          : plan.conflicts.find(({ copies }) => copies.length > 1);
      if (!conflict || (!ask && auto.has(conflict.id))) {
        record(plan, auto, trigger, triggerWasFocused);
        return;
      }
      dialogTrigger = trigger ?? null;
      dialogTriggerWasFocused = triggerWasFocused;
      inUse =
        matchingCopy(
          plan.current,
          conflict.member,
          latest.recordedCopies?.[conflict.id]
        )?.id ?? '';
      choice = inUse || (auto.get(conflict.id) ?? '');
      pendingPlan = plan;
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
      Keeps VP estimates accurate.
    </p>
  {/if}
  {#if copyCount > 1}
    <Button
      variant="quiet"
      class="w-full justify-start px-0"
      {disabled}
      aria-label={`${copyCount} in-game sets for ${pokemon}`}
      onpointerdown={keepFocus}
      onclick={(event) => save(event, false, true)}
    >
      <Gamepad2 class="size-4" aria-hidden="true" />
      {copyCount} in-game sets
    </Button>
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
      title={`Record in-game ${browsePokemon(pokemon ?? pendingPlan.incoming[0].member.pokemon)} set`}
      onclose={clearPending}
    >
      <p class="provenance">Tap the recorded set to replace.</p>
      <a
        class="mt-2 mb-3 inline-flex min-h-11 min-w-0 link items-center text-sm wrap-anywhere"
        href={resolve('in-game-sets')}
      >
        View in-game sets
      </a>
      {@const conflict = pendingPlan.conflicts[0]}
      {@const name = browsePokemon(conflict.member.pokemon)}
      <div
        use:restoreFocusFallback
        class="grid min-w-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
      >
        {#each conflict.copies as copy, index (copy.id)}
          <label class="relative block min-w-0 cursor-pointer">
            <input
              type="checkbox"
              class="peer sr-only"
              aria-label={`Replace recorded ${name} set ${index + 1}`}
              checked={choice === copy.id}
              onchange={() => (choice = choice === copy.id ? '' : copy.id)}
            />
            <div
              class="relative rounded-box peer-checked:ring-2 peer-checked:ring-primary after:pointer-events-none after:absolute after:inset-0 after:rounded-box peer-focus-visible:after:bg-base-content/10"
            >
              <MemberCard member={copy.member} />
            </div>
            <span class="provenance mt-1 block">
              Set {index + 1} · {formatVp(
                setVpCost(copy.member, conflict.member).vp
              )} of changes
            </span>
          </label>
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
          disabled={!choice || choice === inUse}
          onclick={recordPending}
        >
          <Save class="size-4" aria-hidden="true" />
          Record set
        </Button>
      {/snippet}
    </Modal>
  {/if}
</div>
