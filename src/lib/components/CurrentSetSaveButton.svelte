<script lang="ts">
  import { resolve } from '$app/paths';
  import Save from '@lucide/svelte/icons/save';
  import { tick } from 'svelte';
  import Modal from '#lib/components/Modal.svelte';
  import type { Member } from '#lib/catalog.js';
  import { browsePokemon, pokemonId } from '#lib/pokemon-names.js';
  import { notify } from '#lib/notifications.js';
  import {
    addCurrentSet,
    autoTargets,
    canAddCopy,
    copiesFor,
    currentSetsSnapshot,
    currentSetsWouldChange,
    matchingCopy,
    prepareCurrentSets,
    readCurrentSets,
    saveCurrentSets,
    targetCopy,
    updateCurrentSet,
    type CurrentSet,
    type CurrentSetSavePlan,
    type TeamScope,
  } from '#lib/current-sets.js';
  import type { BattleFormat } from '#lib/battle-format.js';
  import {
    announceCurrentSetsChanged,
    createCurrentSetRegistry,
    currentSetOwnerMatches,
    rememberCopies,
    removeCopy,
    severalSetsNotice,
  } from '#lib/current-set-registry.svelte.js';
  import { liveSavedTeam } from '#lib/team-collections.js';
  import { teamStore } from '#lib/team-db.js';
  import { canonicalSnapshot } from '#lib/team-history.js';
  import { formatVp, setVpCost } from '#lib/vp-cost.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import MemberCard from '#lib/components/MemberCard.svelte';
  import SetEditorDialog from '#lib/components/SetEditorDialog.svelte';
  import SetEditorSheet from '#lib/components/SetEditorSheet.svelte';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';

  interface Props {
    teamId: string;
    baseline: string;
    members: Member[];
    pokemon?: string;
    memberIndex?: number;
    disabled?: boolean;
    format: BattleFormat;
  }

  let {
    teamId,
    baseline,
    members,
    format,
    pokemon,
    memberIndex,
    disabled = false,
  }: Props = $props();
  const uid = $props.id();
  let alertMessage = $state('');
  let chooser = $state.raw<{
    member: Member;
    sets: readonly CurrentSet[];
    scope: TeamScope;
  } | null>(null);
  let choice = $state('');
  let inUse = $state('');
  let added = $state<{
    id: string;
    member: Member;
    fresh: boolean;
    key: string;
    pin: string | undefined;
  } | null>(null);
  let editorRef = $state<{
    focusInitialSection: () => void;
    dismiss: () => Promise<void>;
  }>();
  let saving = false;
  const registry = createCurrentSetRegistry();
  const pins = () => {
    try {
      return liveSavedTeam(teamStore, teamId)?.recordedCopies;
    } catch {
      return undefined;
    }
  };

  const teamError =
    'This team changed elsewhere. Reopen the team before recording its in-game sets.';
  const readErrorPrefix = 'In-game sets could not be read.';
  const raceError =
    'In-game sets changed while confirming. Try recording again.';

  export function canRecord(): boolean {
    if (disabled || registry.sets === null) return false;
    const scope = { members, format };
    if (memberIndex !== undefined) {
      const member = members[memberIndex];
      return (
        !!member &&
        currentSetsWouldChange(registry.sets, [member], pins(), scope)
      );
    }
    return currentSetsWouldChange(registry.sets, members, pins(), scope);
  }

  export function canRecordNew(): boolean {
    const member = memberIndex === undefined ? undefined : members[memberIndex];
    return (
      !disabled &&
      !!member &&
      !!registry.sets &&
      canAddCopy(registry.sets, member, { members, format })
    );
  }

  export function copyChoice(): { count: number; chosen: number } {
    const member = memberIndex === undefined ? undefined : members[memberIndex];
    if (!member || !registry.sets) return { count: 0, chosen: 0 };
    const scope = { members, format };
    const copies = copiesFor(registry.sets, member, scope);
    const target = targetCopy(
      registry.sets,
      member,
      pins()?.[pokemonId(member.pokemon)],
      scope
    );
    return {
      count: copies.length,
      chosen: target ? copies.indexOf(target) + 1 : 0,
    };
  }

  function hasNewIncoming(plan: CurrentSetSavePlan): boolean {
    return plan.incoming.some(
      ({ member }) => !copiesFor(plan.current, member, plan.scope).length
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

  function clearChooser() {
    chooser = null;
    choice = '';
    inUse = '';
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

  export function choose(): void {
    alertMessage = '';
    if (saving || chooser || disabled || memberIndex === undefined) return;
    try {
      const sets = registry.refresh();
      const latest = sets && liveTeam();
      if (!latest) return;
      const member = latest.members[memberIndex];
      const scope = { members: latest.members, format };
      const copies = copiesFor(sets, member, scope);
      if (!copies.length) {
        saveAsNew();
        return;
      }
      const pin = latest.recordedCopies?.[pokemonId(member.pokemon)];
      choice = targetCopy(sets, member, pin, scope)?.id ?? '';
      inUse =
        copies.find((copy) => copy.id === pin)?.id ??
        matchingCopy(sets, member, undefined, scope)?.id ??
        '';
      chooser = { member, sets, scope };
    } catch (caught) {
      reportError(caught);
    }
  }

  function useChoice() {
    const open = chooser;
    if (!open || !choice || choice === inUse) return;
    try {
      if (!liveTeam()) return;
      const name = browsePokemon(open.member.pokemon);
      const position =
        copiesFor(open.sets, open.member, open.scope).findIndex(
          (copy) => copy.id === choice
        ) + 1;
      rememberCopies(teamId, open.sets, {
        [pokemonId(open.member.pokemon)]: choice,
      });
      notify(`This team now uses in-game ${name} set ${position}.`);
    } catch (caught) {
      reportError(caught);
    } finally {
      const error = alertMessage;
      clearChooser();
      if (error) {
        alertMessage = '';
        void tick().then(() => (alertMessage = error));
      }
    }
  }

  export function save(event?: MouseEvent, quiet = false): void {
    alertMessage = '';
    if (saving || chooser || disabled) return;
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
      const plan = prepareCurrentSets(
        localStorage,
        selectedMembers,
        latest.recordedCopies,
        { members: latest.members, format }
      );
      if (!plan.conflicts.length && !hasNewIncoming(plan)) {
        rememberCopies(teamId, plan.current);
        registry.refresh();
        if (!quiet) notify('No in-game sets changed.');
        if (trigger) restoreFocus(trigger, triggerWasFocused);
        return;
      }
      record(
        plan,
        autoTargets(plan, latest.recordedCopies),
        trigger,
        triggerWasFocused
      );
    } catch (caught) {
      registry.refresh();
      reportError(caught);
    }
  }

  export function saveAsNew(event?: MouseEvent): void {
    alertMessage = '';
    if (saving || chooser || added || disabled || memberIndex === undefined)
      return;
    const trigger = event?.currentTarget as HTMLButtonElement | undefined;
    const triggerWasFocused = !!trigger && document.activeElement === trigger;
    saving = true;
    try {
      if (!currentSetOwnerMatches()) {
        registry.refresh();
        alertMessage = registry.error;
        return;
      }
      const member = liveTeam()?.members[memberIndex];
      if (!member) return;
      const key = pokemonId(member.pokemon);
      const pin = pins()?.[key];
      const entry = addCurrentSet(localStorage, member);
      rememberCopies(teamId, readCurrentSets(localStorage), {
        [key]: entry.id,
      });
      announceCurrentSetsChanged();
      added = {
        id: entry.id,
        member: structuredClone(entry.member),
        fresh: true,
        key,
        pin,
      };
    } catch (caught) {
      registry.refresh();
      reportError(caught);
    } finally {
      saving = false;
      if (trigger) restoreFocus(trigger, triggerWasFocused);
    }
  }

  function saveAdded(next: Member): boolean {
    if (!added) return false;
    if (!currentSetOwnerMatches()) {
      registry.refresh();
      alertMessage = registry.error;
      return false;
    }
    try {
      updateCurrentSet(localStorage, added.id, next);
      announceCurrentSetsChanged();
      added.fresh = false;
      return true;
    } catch (caught) {
      reportError(caught);
      return false;
    }
  }

  function discardAdded() {
    if (!added) return;
    try {
      const { id, key, pin } = added;
      const sets = removeCopy(id);
      if (pin && sets.some((copy) => copy.id === pin))
        rememberCopies(teamId, sets, { [key]: pin });
      notify('Discarded the new in-game set.');
    } catch (caught) {
      reportError(caught);
    }
    added = null;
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
  <p
    role="alert"
    class="mt-2 text-sm {registry.error || alertMessage
      ? ''
      : 'sr-only'} {memberIndex === undefined ? 'order-last basis-full' : ''}"
    style="color: var(--color-error-content)"
  >
    {registry.error || alertMessage}
  </p>
  {#if chooser}
    {@const name = browsePokemon(chooser.member.pokemon)}
    <Modal title={`Choose in-game ${name} set`} onclose={clearChooser}>
      <p class="provenance">Recording this team replaces the set you choose.</p>
      <a
        class="mt-2 mb-3 inline-flex min-h-11 min-w-0 link items-center text-sm wrap-anywhere"
        href={resolve('in-game-sets')}
      >
        View in-game sets
      </a>
      <div
        class="grid min-w-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
      >
        {#each copiesFor(chooser.sets, chooser.member, chooser.scope) as copy, index (copy.id)}
          <label class="relative block min-w-0 cursor-pointer">
            <input
              type="checkbox"
              class="peer sr-only"
              aria-label={`Use ${name} set ${index + 1}`}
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
                setVpCost(copy.member, chooser.member).vp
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
          onclick={clearChooser}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!choice || choice === inUse}
          onclick={useChoice}
        >
          Use set
        </Button>
      {/snippet}
    </Modal>
  {/if}
  {#if added}
    {@const current = added}
    <SetEditorDialog
      label={`Edit in-game ${current.member.pokemon} set`}
      ondismiss={() => editorRef?.dismiss()}
      onopen={() => editorRef?.focusInitialSection()}
    >
      {#if current.fresh}
        <div
          class="flex shrink-0 items-center border-b border-base-300 px-5 py-2 sm:px-6 phone-landscape:py-0.5"
        >
          <Button variant="danger-quiet" class="ms-auto" onclick={discardAdded}>
            Discard new set
          </Button>
        </div>
      {/if}
      <SetEditorSheet
        bind:this={editorRef}
        member={current.member}
        teams={catalogState.catalog.teams}
        currentRegulation={catalogState.catalog.currentRegulation}
        initialField="item"
        lockPokemon
        onchange={saveAdded}
        onclose={() => (added = null)}
        onpendingchange={() => {}}
      />
    </SetEditorDialog>
  {/if}
</div>
