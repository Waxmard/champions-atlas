<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import Copy from '@lucide/svelte/icons/copy';
  import FileText from '@lucide/svelte/icons/file-text';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import MoreActions from '#lib/components/MoreActions.svelte';
  import { notify } from '#lib/notifications.js';
  import { pushNow } from '#lib/sync.svelte.js';
  import { moveSavedTeamToWishlist } from '#lib/team-collections.js';
  import { teamStore } from '#lib/team-db.js';
  import { SavedTeamError } from '#lib/team-store.js';

  interface Props {
    teamId: string;
    name: string;
    baseline: string;
    disabled: boolean;
    dirty: boolean;
    locked: boolean;
    oncopy: () => void;
    ontext: () => void;
    ondelete: () => void;
    onerror: (message: string) => void;
  }

  let {
    teamId,
    name,
    baseline,
    disabled,
    dirty,
    locked,
    oncopy,
    ontext,
    ondelete,
    onerror,
  }: Props = $props();
  let pending = $state(false),
    movedId = $state<string | null>(null);
  const moveDisabled = $derived(
    disabled || dirty || pending || movedId === teamId
  );

  async function move() {
    if (moveDisabled) return;
    const id = teamId;
    if (!confirm(`Move “${name}” to Wishlist?`)) return;
    pending = true;
    onerror('');
    try {
      await moveSavedTeamToWishlist(teamStore, id, baseline);
    } catch (error) {
      onerror(
        error instanceof SavedTeamError
          ? error.message
          : 'Could not move this team to Wishlist. Check app storage access and available space. Your team was not changed.'
      );
      pending = false;
      return;
    }

    movedId = id;
    void pushNow();
    try {
      await goto(resolve('wishlist'));
    } catch {
      onerror('Team moved to Wishlist, but Wishlist could not be opened.');
      return;
    } finally {
      pending = false;
    }
    notify('Team moved to Wishlist.');
  }
</script>

<MoreActions>
  <DropdownMenu.Item class="option-row" disabled={locked} onSelect={oncopy}>
    <Copy class="size-4" aria-hidden="true" />
    Copy team text
  </DropdownMenu.Item>
  <DropdownMenu.Item class="option-row" disabled={locked} onSelect={ontext}>
    <FileText class="size-4" aria-hidden="true" />
    Team text
  </DropdownMenu.Item>
  <DropdownMenu.Item
    class="option-row"
    disabled={moveDisabled}
    onSelect={() => void move()}
  >
    <Bookmark class="size-4" aria-hidden="true" />
    Move to Wishlist
  </DropdownMenu.Item>
  <DropdownMenu.Item
    class="option-row text-error-content"
    disabled={locked || pending || movedId === teamId}
    onSelect={ondelete}
  >
    <Trash2 class="size-4" aria-hidden="true" />
    Delete team
  </DropdownMenu.Item>
</MoreActions>
