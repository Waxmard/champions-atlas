<script lang="ts">
  import ArrowRightLeft from '@lucide/svelte/icons/arrow-right-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Copy from '@lucide/svelte/icons/copy';
  import Crosshair from '@lucide/svelte/icons/crosshair';
  import FileText from '@lucide/svelte/icons/file-text';
  import Info from '@lucide/svelte/icons/info';
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import type { ResolvedPathname } from '$app/types';
  import BackBar from '#lib/components/BackBar.svelte';
  import CurrentSetSaveButton from '#lib/components/CurrentSetSaveButton.svelte';
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  import Modal from '#lib/components/Modal.svelte';
  import SavedTeamActions from '#lib/components/SavedTeamActions.svelte';
  import RecordPanel from '#lib/components/RecordPanel.svelte';
  import MemberCurrentSetControls from '#lib/components/MemberCurrentSetControls.svelte';
  import TeamSetGrid from '#lib/components/TeamSetGrid.svelte';
  import SwapSuggestions from '#lib/components/SwapSuggestions.svelte';
  import TeamMatchups from '#lib/components/TeamMatchups.svelte';
  import Star from '@lucide/svelte/icons/star';
  import Swords from '@lucide/svelte/icons/swords';
  import { Button } from '#lib/components/ui/button/index.js';
  import SetEditorDialog from '#lib/components/SetEditorDialog.svelte';
  import SetEditorSheet from '#lib/components/SetEditorSheet.svelte';
  import TeamSources from '#lib/components/TeamSources.svelte';
  import { canonicalSnapshot } from '#lib/team-history.js';
  import { copyText } from '#lib/clipboard.js';
  import { notify } from '#lib/notifications.js';
  import { type Member } from '#lib/catalog.js';
  import { memberRosterError, parseTeamPaste } from '#lib/member-validation.js';
  import { exportPaste, saveTeam, type SavedTeam } from '#lib/workbench.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import { pushNow, sync } from '#lib/sync.svelte.js';
  import * as collections from '#lib/team-collections.js';
  import { teamStore } from '#lib/team-db.js';
  import { autoRecordTeam } from '#lib/current-set-registry.svelte.js';
  import { SavedTeamError } from '#lib/team-store.js';
  type TeamPanel = 'details' | 'swaps' | 'matchups' | 'text';
  const tools = [
    ['details', 'Details', Info],
    ['swaps', 'Swaps', ArrowRightLeft],
    ['text', 'Team text', FileText],
  ] as const;
  let {
    teamId,
    busy,
    backHref,
    notices,
    onchange,
    ondelete,
  }: {
    teamId: string;
    busy: boolean;
    backHref: ResolvedPathname;
    notices: Snippet;
    onchange: () => void;
    ondelete: () => void;
  } = $props();
  let favorites = $state<SavedTeam[]>([]),
    draft = $state<SavedTeam | null>(null),
    baseline = $state(''),
    visitBaseline = $state<{ id: string; members: Member[] } | null>(null),
    ready = $state(false),
    errorMessage = $state(''),
    nameError = $state(''),
    storageError = $state(''),
    pasteText = $state(''),
    pasteError = $state(''),
    stale = $state(false),
    panel = $state<TeamPanel | null>(null),
    activeEditIndex = $state<number | null>(null),
    activeEditField = $state<EditableSetField>('set'),
    activeEditMoveSlot = $state(0),
    editorPending = $state(false),
    editorMember = $state<Member | null>(null),
    editorRef = $state<{
      focusInitialSection: () => void;
      flush: () => Promise<boolean>;
      dismiss: () => Promise<void>;
    }>(),
    swapsRef = $state<{
      previewing: () => boolean;
      applyPreview: () => void;
    }>(),
    queued = $state(0),
    appliedRevision = 0;
  let turn: Promise<unknown> = Promise.resolve();
  const saving = $derived(queued > 0);
  const teams = $derived(catalogState.catalog.teams);
  const current = $derived(catalogState.catalog.currentRegulation);
  const editing = $derived(activeEditIndex !== null);
  const hasTeam = $derived(ready && !storageError && !!draft);
  const changed = $derived(!!draft && pasteText !== exportPaste(draft.members));
  const favoriteSources = $derived(
    favorites.filter((team) => team.id !== draft?.id)
  );
  const dirty = $derived(
    (!!draft && draft.name !== (baseline ? JSON.parse(baseline).name : '')) ||
      editorPending ||
      changed
  );
  const contentSnapshot = (team: Pick<SavedTeam, 'name' | 'members'>) =>
    canonicalSnapshot({ name: team.name, members: team.members });
  function load() {
    try {
      const allSaved = teamStore.teams();
      const entry = allSaved.find(
        (team) => team.id === teamId && collections.isSavedTeam(team)
      );
      if (!entry) return;
      favorites = collections.favoriteTeams(allSaved, catalogState.format);
      storageError = '';
      draft = structuredClone(entry);
      pasteText = exportPaste(draft.members);
      pasteError = '';
      baseline = contentSnapshot(entry);
      visitBaseline ??= {
        id: entry.id,
        members: structuredClone(entry.members),
      };
      editorPending = stale = false;
      activeEditIndex = editorMember = null;
      errorMessage = nameError = '';
    } catch {
      storageError =
        'Saved teams could not be read. Check app storage access. Existing data has been left untouched.';
    }
  }
  const persistDraft = async () => {
    await editorRef?.flush();
    saveTeamName();
  };
  onMount(() => {
    ready = true;
    load();
    const warn = (e: BeforeUnloadEvent) =>
      dirty && (e.preventDefault(), (e.returnValue = ''));
    const onVis = () => document.visibilityState === 'hidden' && persistDraft();
    window.addEventListener('beforeunload', warn);
    window.addEventListener('pagehide', persistDraft);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pagehide', persistDraft);
      document.removeEventListener('visibilitychange', onVis);
    };
  });
  $effect(() => {
    if (
      !ready ||
      dirty ||
      editing ||
      busy ||
      saving ||
      (sync.revision === appliedRevision && !stale)
    )
      return;
    appliedRevision = sync.revision;
    untrack(load);
  });
  beforeNavigate(({ cancel, willUnload, shallow, type }) => {
    if ((shallow && type === 'goto') || willUnload || !dirty) return;
    try {
      if (!collections.liveSavedTeam(teamStore, teamId)) return;
    } catch {
      return;
    }
    if (!confirm('Discard unsaved input?')) cancel();
  });
  function setPanel(next: TeamPanel | null): boolean {
    if (changed) return false;
    if (panel === 'details' && next !== 'details') {
      saveTeamName();
      if (nameError) return false;
    }
    panel = next;
    return true;
  }
  function closePanel() {
    if (changed) {
      if (!confirm('Discard unsaved input?')) return;
      pasteText = draft ? exportPaste(draft.members) : '';
      pasteError = '';
    }
    setPanel(null);
  }
  function blurName(e: FocusEvent) {
    if (
      e.relatedTarget instanceof Element &&
      e.relatedTarget.closest('[data-preserve-team-name]')
    )
      return;
    saveTeamName();
  }
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    queued++;
    const run = turn.then(task, task).finally(() => queued--);
    turn = run;
    return run;
  }
  async function persistNow(
    patch: (team: SavedTeam) => SavedTeam,
    saveName = false,
    savePaste = false
  ): Promise<boolean> {
    if (!draft || (changed && !savePaste)) return false;
    try {
      const latest = collections.liveSavedTeam(teamStore, draft.id);
      if (!latest || contentSnapshot(latest) !== baseline) {
        stale = true;
        errorMessage =
          'This team changed elsewhere. Close and reopen the editor before saving.';
        return false;
      }
      const next = patch(latest);
      const allSaved = await saveTeam(teamStore, next);
      favorites = collections.favoriteTeams(allSaved, catalogState.format);
      const persisted = allSaved.find(({ id }) => id === next.id);
      if (!persisted) throw new Error('saved team is missing after saving');
      const pendingName = draft.name;
      baseline = contentSnapshot(persisted);
      draft = structuredClone(persisted);
      if (!saveName) draft.name = pendingName;
      pasteText = exportPaste(draft.members);
      pasteError = '';
      storageError = nameError = errorMessage = '';
      void pushNow();
      onchange();
      return true;
    } catch {
      errorMessage =
        'Could not save changes. Check app storage access and available space. Your edits are still here; existing saved data was not replaced.';
      return false;
    }
  }
  const persistChange = (
    patch: (team: SavedTeam) => SavedTeam,
    saveName = false,
    savePaste = false
  ) => enqueue(() => persistNow(patch, saveName, savePaste));
  const recordPlayed = () => {
    const team = draft?.current
      ? collections.liveSavedTeam(teamStore, draft.id)
      : null;
    if (team) autoRecordTeam(team, true);
  };
  const changeRecord = async (
    key: 'wins' | 'losses',
    step: number,
    played = false
  ) => {
    const saved = await persistChange((team) => {
      const record = team.record ?? { wins: 0, losses: 0 };
      const count = Math.min(9999, Math.max(0, record[key] + step));
      return { ...team, record: { ...record, [key]: count } };
    });
    if (saved && played) recordPlayed();
    return saved;
  };
  const resetRecord = () =>
    persistChange((team) => ({ ...team, record: { wins: 0, losses: 0 } }));
  const toggleFavorite = () =>
    persistChange(({ favorite, ...team }) =>
      favorite ? team : { ...team, favorite: true }
    );
  const toggleCurrent = () => enqueue(toggleCurrentNow);
  async function toggleCurrentNow() {
    if (!draft) return;
    const next = !draft.current;
    try {
      await collections.setCurrentTeam(teamStore, draft.id, next);
      if (next) draft.current = true;
      else delete draft.current;
      errorMessage = '';
      void pushNow();
      onchange();
      if (next) {
        const team = collections.liveSavedTeam(teamStore, draft.id);
        if (team) autoRecordTeam(team);
      }
    } catch (error) {
      errorMessage =
        error instanceof SavedTeamError
          ? error.message
          : 'Could not update this team. Existing saved teams have been left untouched.';
    }
  }
  function saveTeamName() {
    if (!draft || changed) return;
    const name = draft.name.trim();
    if (!name) {
      errorMessage = '';
      nameError = 'Give this team a name.';
      return;
    }
    nameError = '';
    if (baseline && name === JSON.parse(baseline).name)
      return void (draft.name = name);
    void persistChange((team) => ({ ...team, name }), true);
  }
  const replaceSlot = (members: Member[], index: number, next: Member) =>
    members.map((m, slot) => (slot === index ? structuredClone(next) : m));
  async function saveMember(index: number, member: Member): Promise<boolean> {
    return (
      !!draft &&
      (await persistChange((t) => ({
        ...t,
        members: replaceSlot(t.members, index, $state.snapshot(member)),
      })))
    );
  }
  async function saveTeamPaste() {
    if (!draft || !changed || editing || busy || stale) return;
    try {
      const members = parseTeamPaste(pasteText, draft.members);
      if (await persistChange((team) => ({ ...team, members }), false, true)) {
        panel = null;
        notify('Team text saved.');
      }
    } catch (e) {
      pasteError =
        e instanceof Error ? e.message : 'Invalid Showdown team text.';
    }
  }
  function slotRevertReason(index: number): string {
    const target = visitBaseline?.members[index];
    if (!draft || !target) return '';
    const teammates = draft.members.filter((_, slot) => slot !== index);
    return memberRosterError(target, teammates)
      ? `${target.pokemon} is already in another slot. Change that Pokémon first, then revert.`
      : '';
  }
  function canRevertSlot(index: number): boolean {
    const target = visitBaseline?.members[index];
    return (
      !!(draft && !changed && !editing && !busy && target) &&
      canonicalSnapshot(target) !== canonicalSnapshot(draft.members[index]) &&
      !slotRevertReason(index)
    );
  }
  async function revertSlot(index: number) {
    const target = visitBaseline?.members[index];
    if (!target || !canRevertSlot(index)) return;
    if (
      await persistChange((t) => ({
        ...t,
        members: replaceSlot(t.members, index, $state.snapshot(target)),
      }))
    ) {
      notify('Set changes reverted.');
      void tick().then(() => focusSetField(index, 'pokemon'));
    }
  }
  const focusSetField = (i: number, field: EditableSetField, move = 0) => {
    const slot = document.getElementById(`pokemon-slot-${i}`);
    const sel =
      field === 'moves'
        ? `[data-move-slot="${move}"]`
        : `[data-set-field="${field}"]`;
    (
      slot?.querySelector<HTMLElement>(sel) ??
      slot?.querySelector<HTMLElement>('[data-set-field="pokemon"]')
    )?.focus({ preventScroll: true });
  };
  const openSetEditor = (i: number, field: EditableSetField, move = 0) => {
    const member = !changed && !editing ? draft?.members[i] : null;
    if (!member) return;
    editorPending = false;
    [activeEditIndex, activeEditField, activeEditMoveSlot] = [i, field, move];
    editorMember = structuredClone($state.snapshot(member));
  };

  function closeSetEdit() {
    const [slot, field, move] = [
      activeEditIndex,
      activeEditField,
      activeEditMoveSlot,
    ];
    activeEditIndex = editorMember = null;
    editorPending = false;
    if (slot !== null) void tick().then(() => focusSetField(slot, field, move));
  }
  async function applySwap(slot: number, member: Member): Promise<boolean> {
    if (!draft || changed || editing || busy || stale) return false;
    const applied = await persistChange((team) => ({
      ...team,
      members: replaceSlot(team.members, slot, $state.snapshot(member)),
    }));
    if (applied) {
      panel = null;
      notify('Swap applied.');
    }
    return applied;
  }
  async function copyPaste() {
    if (!draft || changed || editing) return;
    if (await copyText(exportPaste(draft.members))) {
      errorMessage = '';
      notify('Team text copied.');
    } else if (setPanel('text'))
      pasteError =
        'Clipboard unavailable. Select and copy the team text above.';
  }
</script>

<BackBar href={backHref} label="Saved">
  {#if !storageError && draft}
    <Button
      variant="quiet"
      size="icon-compact"
      class="min-h-11 min-w-11 text-primary hover:text-primary phone-landscape:min-h-9"
      aria-label="Team matchups"
      title="Team matchups"
      aria-haspopup="dialog"
      disabled={changed || editing || busy}
      onclick={() => setPanel('matchups')}
    >
      <Crosshair class="size-5" aria-hidden="true" />
    </Button>
    <Button
      variant="quiet"
      size="icon-compact"
      class="min-h-11 min-w-11 phone-landscape:min-h-9"
      aria-label="Favorite"
      aria-pressed={!!draft.favorite}
      title={draft.favorite ? 'Remove from favorites' : 'Add to favorites'}
      disabled={changed || editing || busy || stale}
      onclick={toggleFavorite}
    >
      <Star
        class="size-4 {draft.favorite ? 'fill-current' : ''}"
        aria-hidden="true"
      />
    </Button>
    <Button
      variant="quiet"
      size="icon-compact"
      class="min-h-11 min-w-11 phone-landscape:min-h-9"
      aria-label="Copy team text"
      title="Copy team text"
      data-team-action="copy"
      disabled={changed || editing || busy}
      onclick={copyPaste}
    >
      <Copy class="size-4" aria-hidden="true" />
    </Button>
    {#key draft.id}
      <SavedTeamActions
        teamId={draft.id}
        name={draft.name}
        {baseline}
        {dirty}
        disabled={changed || editing || busy || stale}
        deleteDisabled={editing || busy}
        {ondelete}
        onerror={(message) => (errorMessage = message)}
      />
    {/key}
  {/if}
</BackBar>
{@render notices()}
<div
  class="team-workspace mt-2 grid min-w-0 items-start gap-2 {ready && !hasTeam
    ? 'pt-2'
    : 'team-band'}"
>
  <div class="team-controls min-w-0 space-y-2 wrap-anywhere">
    {#if storageError || errorMessage}<p
        role="alert"
        class="plate max-w-[68ch] px-4 py-3 text-body leading-relaxed"
        style="color: var(--color-error-content)"
      >
        {storageError || errorMessage}
      </p>{/if}
    {#if !storageError && draft}
      {@const heading = collections.savedTeamHeading(draft)}
      <div class="min-w-0">
        <h1
          class="line-clamp-2 font-display text-xl leading-tight font-bold tracking-tight wrap-anywhere"
        >
          {heading.title}
        </h1>
        {#if heading.context}<p class="provenance line-clamp-1 wrap-anywhere">
            {heading.context}
          </p>{/if}
      </div>
      {#key draft.id}
        <div
          class="flex min-w-0 flex-wrap items-center gap-x-2 [&>div>button]:order-1 [&>div>button]:h-auto [&>div>button]:min-h-11 [&>div>button]:w-full [&>div>button]:max-w-full [&>div>button]:justify-start [&>div>button]:gap-1 [&>div>button]:px-2 [&>div>button]:text-start [&>div>button]:whitespace-normal [&>div>p]:px-2"
        >
          <RecordPanel
            record={draft.record ?? { wins: 0, losses: 0 }}
            disabled={changed || editing || busy || stale}
            onstep={changeRecord}
            onreset={resetRecord}
          />
          <Button
            variant="quiet"
            class="min-h-11 min-w-31 shrink-0 gap-1 rounded-box px-2 {draft.current
              ? 'border-primary! bg-primary text-primary-content hover:bg-primary hover:text-primary-content'
              : 'border-base-300!'}"
            title={draft.current
              ? 'Stop using as current team'
              : 'Use as current team'}
            disabled={changed || editing || busy || stale}
            onclick={toggleCurrent}
          >
            <Swords class="size-4" aria-hidden="true" />
            <span>{draft.current ? 'Current team' : 'Make current'}</span>
          </Button>
          <CurrentSetSaveButton
            teamId={draft.id}
            {baseline}
            members={draft.members}
            format={collections.savedFormat(draft)}
            disabled={changed || editing || busy || stale}
          />
        </div>
      {/key}
    {/if}
  </div>
  {#if ready && !storageError && draft}
    {@const activeTeam = draft}
    {#key draft.id}
      <section aria-label="Your team" class="enter-fade team-sheet min-w-0">
        <TeamSetGrid
          members={draft.members}
          format={collections.savedFormat(activeTeam)}
        >
          {#snippet renderMember(index)}
            <MemberCurrentSetControls
              teamId={activeTeam.id}
              {baseline}
              members={activeTeam.members}
              format={collections.savedFormat(activeTeam)}
              memberIndex={index}
              disabled={changed || editing || busy || stale}
              {editing}
              onedit={(field, moveSlot) =>
                openSetEditor(index, field, moveSlot)}
              onrevert={() => revertSlot(index)}
              revertDisabled={!canRevertSlot(index)}
              revertReason={slotRevertReason(index)}
            />
          {/snippet}
        </TeamSetGrid>
      </section>
    {/key}
  {/if}
</div>
{#if ready && !storageError && draft}
  {@const team = draft}
  {#if changed}
    <p role="status" class="provenance mt-1">
      Save or reset team text before changing the team.
    </p>
  {/if}
  <div
    role="group"
    aria-label="Team tools"
    class="mt-4 grid min-w-0 grid-cols-3 gap-2"
  >
    <button
      type="button"
      class="plate col-span-3 flex min-h-16 min-w-0 cursor-pointer items-center gap-3 border-primary bg-primary/10 px-4 py-3 text-start transition-[background-color,scale] hover:bg-primary/20 focus-visible:bg-primary/20 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 phone-landscape:min-h-11 phone-landscape:py-1.5"
      aria-label="Matchups"
      aria-describedby="matchups-hint"
      aria-haspopup="dialog"
      disabled={changed}
      onclick={() => setPanel('matchups')}
    >
      <Crosshair class="size-6 shrink-0 text-primary" aria-hidden="true" />
      <span class="min-w-0 flex-1">
        <span class="block text-body font-bold">Matchups</span>
        <span id="matchups-hint" class="provenance block">
          See how your team fares against a Pokémon.
        </span>
      </span>
      <ChevronRight class="size-5 shrink-0 text-muted" aria-hidden="true" />
    </button>
    {#each tools as [id, label, Icon] (id)}
      <button
        type="button"
        class="plate flex min-h-18 min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 px-2 py-2.5 text-sm font-semibold transition-[background-color,scale] hover:bg-base-200 focus-visible:bg-base-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 phone-landscape:min-h-11 phone-landscape:flex-row phone-landscape:py-1.5"
        aria-haspopup="dialog"
        disabled={changed && id !== 'text'}
        onclick={() => setPanel(id)}
      >
        <Icon class="size-5 text-muted" aria-hidden="true" />
        {label}
      </button>
    {/each}
  </div>
  {#if panel}
    <Modal
      title={tools.find(([id]) => id === panel)?.[1] ?? 'Matchups'}
      onclose={closePanel}
      tall={panel === 'matchups'}
    >
      {#snippet actions(close)}
        {#if panel === 'text'}
          <Button variant="quiet" class="me-auto" onclick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!changed || editing || busy || stale}
            onclick={saveTeamPaste}
          >
            Save team text
          </Button>
        {:else if panel === 'swaps' && swapsRef?.previewing()}
          <Button variant="quiet" class="me-auto" onclick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={changed || editing || busy || stale}
            onclick={() => swapsRef?.applyPreview()}
          >
            Apply swap
          </Button>
        {:else if panel === 'matchups'}
          <Button variant="quiet" onclick={close}>Close</Button>
        {:else}
          <Button variant="primary" onclick={close}>Done</Button>
        {/if}
      {/snippet}
      {#if errorMessage}
        <p
          role="alert"
          class="mb-3 text-sm"
          style="color: var(--color-error-content)"
        >
          {errorMessage}
        </p>
      {/if}
      {#if panel === 'details'}
        {@const match = collections.resolveCatalogTeam(team.original, teams)}
        <div class="min-w-0 space-y-3">
          <div class="min-w-0">
            <label class="term block">
              Team name
              <input
                id="team-name"
                class="input mt-1.5 min-h-11 w-full text-base"
                maxlength="200"
                disabled={changed}
                aria-invalid={nameError ? 'true' : undefined}
                aria-describedby="team-name-error"
                bind:value={team.name}
                oninput={() => (nameError = '')}
                onblur={blurName}
                onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            </label>
            <p id="team-name-error" class="mt-1 text-sm text-error-content">
              {nameError}
            </p>
          </div>
          <TeamSources {team} currentRegulation={current} />
          {#if match}<a
              class="inline-flex min-h-11 min-w-0 link items-center text-sm wrap-anywhere"
              href={resolve(`teams/${match.id}`)}
            >
              View catalog details
            </a>{/if}
          <div class="min-w-0 space-y-1">
            <p class="provenance">
              {dirty ? 'Unsaved input.' : 'Saved on this device.'}
            </p>
            {#if team.name !== team.original.name}
              <p class="provenance max-w-full min-w-0 wrap-anywhere">
                Original: {team.original.name}
              </p>
            {/if}
          </div>
        </div>
      {:else if panel === 'swaps'}
        <SwapSuggestions
          bind:this={swapsRef}
          members={team.members}
          {teams}
          currentRegulation={current}
          favoriteTeams={favoriteSources}
          disabled={changed || editing || busy || stale}
          onapply={applySwap}
        />
      {:else if panel === 'matchups'}
        <TeamMatchups
          members={team.members}
          {teams}
          currentRegulation={current}
        />
      {:else}
        <p class="provenance max-w-[68ch]">
          Team text normalizes to Pokémon Champions format (EVs out of 32, no
          IVs); unknown details stay omitted.
        </p>
        <textarea
          aria-label="Showdown team text"
          class="textarea mt-1 min-h-72 w-full p-2 font-mono text-xs leading-5"
          bind:value={pasteText}
          oninput={() => (pasteError = '')}
          disabled={editing || busy || stale}></textarea>
        {#if pasteError}<p role="alert" class="mt-1 text-sm text-error-content">
            {pasteError}
          </p>{/if}
        <div class="mt-1 flex flex-wrap gap-2">
          <Button
            variant="quiet"
            disabled={!changed || editing || busy}
            onclick={() => {
              if (draft) pasteText = exportPaste(draft.members);
              pasteError = '';
            }}
          >
            Reset text
          </Button>
        </div>
      {/if}
    </Modal>
  {/if}
{/if}
{#if activeEditIndex !== null && draft && editorMember}
  {@const editIndex = activeEditIndex}
  <SetEditorDialog
    label={`Edit ${editorMember.pokemon} set`}
    ondismiss={() => editorRef?.dismiss()}
    onopen={() => editorRef?.focusInitialSection()}
  >
    <SetEditorSheet
      bind:this={editorRef}
      member={editorMember}
      originalMembers={draft.original.members}
      {teams}
      currentRegulation={current}
      initialField={activeEditField}
      teammates={draft.members.filter((_, i) => i !== editIndex)}
      favoriteTeams={favoriteSources}
      format={collections.savedFormat(draft)}
      onchange={(next) => saveMember(editIndex, next)}
      onclose={closeSetEdit}
      onpendingchange={(value) => (editorPending = value)}
    />
  </SetEditorDialog>
{/if}
