<script lang="ts">
  import { onDestroy } from 'svelte';
  import CurrentSetChooser from '#lib/components/CurrentSetChooser.svelte';
  import {
    announceCurrentSetsChanged,
    copyPrompt,
    currentSetOwnerMatches,
    rememberCopies,
    severalSetsNotice,
  } from '#lib/current-set-registry.svelte.js';
  import {
    inGameId,
    readCurrentSets,
    recordKnownCopies,
  } from '#lib/current-sets.js';
  import { notify } from '#lib/notifications.js';
  import { savedFormat } from '#lib/team-collections.js';

  const open = $derived(copyPrompt.current);
  const member = $derived(open?.members[0]);
  const scope = $derived(
    open && { members: open.team.members, format: savedFormat(open.team) }
  );

  onDestroy(() => copyPrompt.set(null));

  function use(id: string) {
    if (!open || !member || !scope) return;
    try {
      if (!currentSetOwnerMatches()) return copyPrompt.set(null);
      const key = inGameId(member);
      recordKnownCopies(
        localStorage,
        [member],
        { [key]: id },
        scope,
        open.sets
      );
      const sets = readCurrentSets(localStorage);
      rememberCopies(open.team.id, sets, { [key]: id });
      announceCurrentSetsChanged();
      const members = open.members.slice(1);
      copyPrompt.set(
        members.length ? { team: open.team, members, sets } : null
      );
      if (!members.length)
        notify("Recorded this team's in-game sets on this device.");
    } catch (error) {
      copyPrompt.set(null);
      notify(
        `Could not record in-game sets. ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  function cancel() {
    if (open) notify(severalSetsNotice(open.members.length));
    copyPrompt.set(null);
  }
</script>

{#if open && member && scope}
  {#key member}
    <CurrentSetChooser
      {member}
      sets={open.sets}
      {scope}
      onuse={use}
      onclose={cancel}
    />
  {/key}
{/if}
