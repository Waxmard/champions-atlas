<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import FileText from '@lucide/svelte/icons/file-text';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import { Button } from '#lib/components/ui/button/index.js';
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
    } finally {
      pending = false;
    }
    notify('Team moved to Wishlist.');
  }
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="quiet"
        size="icon-compact"
        class="min-h-11 min-w-11 phone-landscape:min-h-9"
        aria-label="More actions"
      >
        <Ellipsis class="size-4" aria-hidden="true" />
      </Button>
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Portal>
    <DropdownMenu.Content
      side="bottom"
      align="end"
      sideOffset={8}
      class="surface popover-motion z-50 min-w-48 p-1 text-base-content shadow-lg outline-none"
    >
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
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
