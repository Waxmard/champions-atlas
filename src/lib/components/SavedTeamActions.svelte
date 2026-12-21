<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import Swords from '@lucide/svelte/icons/swords';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { Member } from '#lib/catalog.js';
  import CurrentSetSaveButton from '#lib/components/CurrentSetSaveButton.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { notify } from '#lib/notifications.js';
  import { pushNow } from '#lib/sync.svelte.js';
  import { moveSavedTeamToWishlist } from '#lib/team-collections.js';
  import { teamStore } from '#lib/team-db.js';
  import { SavedTeamError } from '#lib/team-store.js';
  import type { BattleFormat } from '#lib/battle-format.js';

  interface Props {
    teamId: string;
    name: string;
    baseline: string;
    members: Member[];
    format: BattleFormat;
    disabled: boolean;
    dirty: boolean;
    deleteDisabled: boolean;
    current: boolean;
    oncurrent: () => void;
    ondelete: () => void;
  }

  let {
    teamId,
    name,
    baseline,
    members,
    format,
    disabled,
    dirty,
    deleteDisabled,
    current,
    oncurrent,
    ondelete,
  }: Props = $props();
  let pending = $state(false),
    movedId = $state<string | null>(null),
    errorMessage = $state('');
  const moveDisabled = $derived(
    disabled || dirty || pending || movedId === teamId
  );
  const action = 'gap-1 px-2';

  async function move() {
    if (moveDisabled) return;
    const id = teamId;
    if (!confirm(`Move “${name}” to Wishlist?`)) return;
    pending = true;
    errorMessage = '';
    try {
      await moveSavedTeamToWishlist(teamStore, id, baseline);
    } catch (error) {
      errorMessage =
        error instanceof SavedTeamError
          ? error.message
          : 'Could not move this team to Wishlist. Check app storage access and available space. Your team was not changed.';
      pending = false;
      return;
    }

    movedId = id;
    void pushNow();
    try {
      await goto(resolve('wishlist'));
    } catch {
      errorMessage =
        'Team moved to Wishlist, but Wishlist could not be opened.';
    } finally {
      pending = false;
    }
    notify('Team moved to Wishlist.');
  }
</script>

<div
  class="flex min-w-0 flex-wrap items-center gap-x-1 [&>div>button]:order-1 [&>div>button]:h-auto [&>div>button]:min-h-11 [&>div>button]:w-full [&>div>button]:max-w-full [&>div>button]:justify-start [&>div>button]:gap-1 [&>div>button]:px-2 [&>div>button]:text-start [&>div>button]:whitespace-normal [&>div>p]:px-2"
>
  <Button variant="quiet" class={action} disabled={moveDisabled} onclick={move}>
    <Bookmark class="size-4" aria-hidden="true" />
    <span>To Wishlist</span>
  </Button>
  <Button
    variant="quiet"
    class="{action} ms-auto {current
      ? 'bg-primary text-primary-content hover:bg-primary hover:text-primary-content'
      : ''}"
    title={current ? 'Stop using as current team' : 'Use as current team'}
    disabled={disabled || pending || movedId === teamId}
    onclick={oncurrent}
  >
    <Swords class="size-4" aria-hidden="true" />
    <span>{current ? 'Current team' : 'Make current'}</span>
  </Button>
  <Button
    variant="danger-quiet"
    class="{action} ms-auto"
    aria-label="Delete team"
    data-preserve-team-name
    disabled={deleteDisabled || pending || movedId === teamId}
    onclick={ondelete}
  >
    <Trash2 class="size-4" aria-hidden="true" />
    <span>Delete</span>
  </Button>
  <CurrentSetSaveButton {teamId} {baseline} {members} {format} {disabled} />
  <p
    role="alert"
    class="order-last basis-full px-2 text-sm {errorMessage
      ? 'pb-1'
      : 'sr-only'}"
    style="color: var(--color-error-content)"
  >
    {errorMessage}
  </p>
</div>
