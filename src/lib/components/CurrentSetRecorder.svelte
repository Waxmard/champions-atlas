<script lang="ts">
  import { tick } from 'svelte';
  import CurrentSetChooser from '#lib/components/CurrentSetChooser.svelte';
  import type { Member } from '#lib/catalog.js';
  import { browsePokemon } from '#lib/pokemon-names.js';
  import { notify } from '#lib/notifications.js';
  import {
    addCurrentSet,
    autoTargets,
    canAddCopy,
    copiesFor,
    currentSetsSnapshot,
    currentSetsWouldChange,
    inGameId,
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
  import { teamStore } from '#lib/team-db.js';
  import { canonicalSnapshot } from '#lib/team-history.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import SetEditorDialog from '#lib/components/SetEditorDialog.svelte';
  import SetEditorSheet from '#lib/components/SetEditorSheet.svelte';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';

  interface Props {
    teamId: string;
    baseline: string;
    members: Member[];
    pokemon: string;
    memberIndex: number;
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
  const storedTeam = () => teamStore.teams().find(({ id }) => id === teamId);
  const pins = () => {
    try {
      return storedTeam()?.recordedCopies;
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
    const member = members[memberIndex];
    return (
      !!member &&
      currentSetsWouldChange(registry.sets, [member], pins(), {
        members,
        format,
      })
    );
  }

  export function canRecordNew(): boolean {
    const member = members[memberIndex];
    return (
      !disabled &&
      !!member &&
      !!registry.sets &&
      canAddCopy(registry.sets, member, { members, format })
    );
  }

  export function copyChoice(): { count: number; chosen: number } | null {
    const member = members[memberIndex];
    if (!member || !registry.sets) return null;
    const scope = { members, format };
    const copies = copiesFor(registry.sets, member, scope);
    const target = targetCopy(
      registry.sets,
      member,
      pins()?.[inGameId(member)],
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
    const latest = storedTeam();
    if (
      !latest ||
      canonicalSnapshot({ name: latest.name, members: latest.members }) !==
        baseline ||
      !latest.members[memberIndex]
    ) {
      alertMessage = teamError;
      return null;
    }
    return latest;
  }

  function focusFallback(): HTMLElement | null {
    return (
      document
        .getElementById(`pokemon-slot-${memberIndex}`)
        ?.querySelector<HTMLElement>('[data-set-field="set"]') ?? null
    );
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

  function showChooser(
    member: Member,
    sets: readonly CurrentSet[],
    scope: TeamScope
  ) {
    const pin = pins()?.[inGameId(member)];
    choice = targetCopy(sets, member, pin, scope)?.id ?? '';
    inUse =
      copiesFor(sets, member, scope).find((copy) => copy.id === pin)?.id ??
      matchingCopy(sets, member, undefined, scope)?.id ??
      '';
    chooser = { member, sets, scope };
  }

  function clearChooser() {
    chooser = null;
    choice = '';
    inUse = '';
  }

  function closeChooser() {
    const error = alertMessage;
    clearChooser();
    if (error) {
      alertMessage = '';
      void tick().then(() => (alertMessage = error));
    }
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
      } else {
        notify(
          `Recorded the in-game ${browsePokemon(pokemon)} set on this device.`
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
    if (saving || chooser || disabled) return;
    try {
      const sets = registry.refresh();
      const latest = sets && liveTeam();
      if (!latest) return;
      const member = latest.members[memberIndex];
      const scope = { members: latest.members, format };
      if (!copiesFor(sets, member, scope).length) {
        notify(`No in-game sets for ${browsePokemon(member.pokemon)} yet.`);
        return;
      }
      showChooser(member, sets, scope);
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
        [inGameId(open.member)]: choice,
      });
      notify(`This team now uses in-game ${name} set ${position}.`);
    } catch (caught) {
      reportError(caught);
    } finally {
      closeChooser();
    }
  }

  function removeChoice() {
    const open = chooser;
    if (!open || !choice) return;
    const name = browsePokemon(open.member.pokemon);
    if (!window.confirm(`Remove this in-game ${name} set?`)) return;
    try {
      if (!currentSetOwnerMatches()) {
        registry.refresh();
        clearChooser();
        return;
      }
      removeCopy(choice);
      const sets = registry.refresh() ?? [];
      notify(`Removed the in-game ${name} set on this device.`);
      if (copiesFor(sets, open.member, open.scope).length)
        showChooser(open.member, sets, open.scope);
      else clearChooser();
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : String(caught);
      alertMessage = detail.startsWith(readErrorPrefix)
        ? detail
        : `Could not remove the in-game set. ${detail}`;
      closeChooser();
    }
  }

  export function save(event?: MouseEvent): void {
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
      const plan = prepareCurrentSets(
        localStorage,
        [latest.members[memberIndex]],
        latest.recordedCopies,
        { members: latest.members, format }
      );
      if (!plan.conflicts.length && !hasNewIncoming(plan)) {
        rememberCopies(teamId, plan.current);
        registry.refresh();
        notify('No in-game sets changed.');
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
    if (saving || chooser || added || disabled) return;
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
      const key = inGameId(member);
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

<div class="px-2.5">
  <p
    role="alert"
    class="mt-2 text-sm {registry.error || alertMessage ? '' : 'sr-only'}"
    style="color: var(--color-error-content)"
  >
    {registry.error || alertMessage}
  </p>
  {#if chooser}
    <CurrentSetChooser
      member={chooser.member}
      sets={chooser.sets}
      scope={chooser.scope}
      bind:choice
      {inUse}
      onuse={useChoice}
      onremove={removeChoice}
      onclose={clearChooser}
    />
  {/if}
  {#if added}
    {const current = $derived(added)}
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
        onchange={saveAdded}
        onclose={() => (added = null)}
        oncancel={discardAdded}
        onpendingchange={() => {}}
      />
    </SetEditorDialog>
  {/if}
</div>
