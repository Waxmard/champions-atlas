<script lang="ts">
  import { tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { fade } from 'svelte/transition';
  import { dur } from '#lib/motion.js';
  import { later } from '#lib/timers.js';
  import { DropdownMenu } from 'bits-ui';
  import ArrowDownToLine from '@lucide/svelte/icons/arrow-down-to-line';
  import ArrowUpToLine from '@lucide/svelte/icons/arrow-up-to-line';
  import Swords from '@lucide/svelte/icons/swords';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Folder from '@lucide/svelte/icons/folder';
  import Star from '@lucide/svelte/icons/star';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import { type Team } from '#lib/catalog.js';
  import { recordSummary, savedTeamHeading } from '#lib/team-collections.js';
  import { createCurrentSetRegistry } from '#lib/current-set-registry.svelte.js';
  import type { SavedTeam } from '#lib/workbench.js';
  import TeamCard from './TeamCard.svelte';
  import { Button } from './ui/button/index.js';

  let {
    collection = 'wishlist',
    entries,
    disabled,
    sortable,
    displayTeam,
    onuse,
    onremove,
    onreorder,
    onfavorite,
    oncurrent,
  }: {
    collection?: 'wishlist' | 'saved';
    entries: SavedTeam[];
    disabled: boolean;
    sortable: boolean;
    displayTeam: (entry: SavedTeam) => Team;
    onuse?: (entry: SavedTeam) => void;
    onremove: (entry: SavedTeam) => void;
    onreorder: (
      orderedIds: string[],
      expectedIds: string[]
    ) => Promise<boolean>;
    onfavorite?: (entry: SavedTeam) => void;
    oncurrent?: (entry: SavedTeam) => void;
  } = $props();

  const currentSets = createCurrentSetRegistry();
  const pinned = $derived(entries[0]?.current ? 1 : 0);
  let list: HTMLUListElement;
  let jump = $state<{
    entry: SavedTeam;
    direction: -1 | 1;
    anchor: HTMLElement;
  } | null>(null);
  let cancelHoldTimer: (() => void) | undefined;
  let holdStart = { x: 0, y: 0 };
  let held = false;

  function focusMoved(id: string, control: 'up' | 'down') {
    void tick().then(() => {
      const item = list?.querySelector<HTMLElement>(
        `[data-wishlist-id="${CSS.escape(id)}"]`
      );
      const requested = item?.querySelector<HTMLButtonElement>(
        `[data-wishlist-control="${control}"]`
      );
      const opposite = item?.querySelector<HTMLButtonElement>(
        `[data-wishlist-control="${control === 'up' ? 'down' : 'up'}"]`
      );
      const target =
        requested && !requested.disabled
          ? requested
          : opposite && !opposite.disabled
            ? opposite
            : null;
      if (!target) return;
      target.focus({ preventScroll: true });
      item?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  async function move(entry: SavedTeam, direction: -1 | 1, toEnd = false) {
    if (disabled || !sortable) return;
    const expectedIds = entries.map(({ id }) => id);
    const index = expectedIds.indexOf(entry.id);
    const next = toEnd
      ? direction < 0
        ? pinned
        : expectedIds.length - 1
      : index + direction;
    if (
      index < pinned ||
      next < pinned ||
      next >= expectedIds.length ||
      next === index
    )
      return;
    const orderedIds = expectedIds.filter((id) => id !== entry.id);
    orderedIds.splice(next, 0, entry.id);
    if (await onreorder(orderedIds, expectedIds))
      focusMoved(entry.id, direction < 0 ? 'up' : 'down');
  }

  function startHold(event: PointerEvent, entry: SavedTeam, direction: -1 | 1) {
    held = false;
    cancelHoldTimer?.();
    const anchor = event.currentTarget as HTMLElement;
    holdStart = { x: event.clientX, y: event.clientY };
    cancelHoldTimer = later(() => {
      held = true;
      jump = { entry, direction, anchor };
    }, 500);
  }

  function trackHold(event: PointerEvent) {
    if (
      Math.hypot(event.clientX - holdStart.x, event.clientY - holdStart.y) > 10
    )
      cancelHoldTimer?.();
  }

  function tap(entry: SavedTeam, direction: -1 | 1) {
    if (held) held = false;
    else void move(entry, direction);
  }
</script>

<ul bind:this={list} class="mt-2 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
  {#each entries as entry, index (entry.id)}
    {const heading = $derived(savedTeamHeading(entry))}
    <li
      class="min-w-0"
      data-wishlist-id={entry.id}
      animate:flip={{ duration: dur(250) }}
      out:fade={{ duration: dur(150) }}
    >
      {#snippet titleActions()}
        <div class="flex gap-2">
          <Button
            variant="quiet"
            size="icon-compact"
            class="size-11 select-none [-webkit-touch-callout:none]"
            data-wishlist-control="up"
            aria-label={`Move ${heading.title} up`}
            title={`Move ${heading.title} up. Hold to move to top`}
            disabled={disabled || index <= pinned}
            onclick={() => tap(entry, -1)}
            onpointerdown={(event) => startHold(event, entry, -1)}
            onpointermove={trackHold}
            onpointerup={() => cancelHoldTimer?.()}
            onpointerleave={() => cancelHoldTimer?.()}
            onpointercancel={() => cancelHoldTimer?.()}
            oncontextmenu={(event) => event.preventDefault()}
          >
            <ArrowUp class="size-4" aria-hidden="true" />
          </Button>
          <Button
            variant="quiet"
            size="icon-compact"
            class="size-11 select-none [-webkit-touch-callout:none]"
            data-wishlist-control="down"
            aria-label={`Move ${heading.title} down`}
            title={`Move ${heading.title} down. Hold to move to bottom`}
            disabled={disabled || index === entries.length - 1}
            onclick={() => tap(entry, 1)}
            onpointerdown={(event) => startHold(event, entry, 1)}
            onpointermove={trackHold}
            onpointerup={() => cancelHoldTimer?.()}
            onpointerleave={() => cancelHoldTimer?.()}
            onpointercancel={() => cancelHoldTimer?.()}
            oncontextmenu={(event) => event.preventDefault()}
          >
            <ArrowDown class="size-4" aria-hidden="true" />
          </Button>
        </div>
      {/snippet}
      {#snippet useAction()}
        <Button
          data-wishlist-use
          variant="quiet"
          class="min-h-11 ps-0 pe-1.5"
          {disabled}
          data-swipe-right
          onclick={() => onuse?.(entry)}
        >
          <Folder class="size-4" aria-hidden="true" />
          <span>Save</span>
        </Button>
      {/snippet}
      {#snippet useSwipe()}
        <Folder class="size-4" aria-hidden="true" />
        <span>Save</span>
      {/snippet}
      {#snippet currentAction()}
        <Button
          variant="quiet"
          size="icon-compact"
          class="size-11 {entry.current
            ? 'bg-primary text-primary-content hover:bg-primary hover:text-primary-content'
            : ''}"
          aria-label="Current team"
          aria-pressed={!!entry.current}
          title={entry.current
            ? 'Stop using as current team'
            : 'Use as current team'}
          {disabled}
          onclick={() => oncurrent?.(entry)}
        >
          <Swords class="size-4" aria-hidden="true" />
        </Button>
      {/snippet}
      <TeamCard
        team={displayTeam(entry)}
        currentSets={entry.current ? null : currentSets.sets}
        {heading}
        titleActions={sortable && !entry.current ? titleActions : undefined}
        leadingActions={onuse
          ? useAction
          : oncurrent
            ? currentAction
            : undefined}
        swipeRight={onuse ? useSwipe : undefined}
        query=""
        href={`${collection}?team=${encodeURIComponent(entry.id)}`}
        fromCatalog={false}
      >
        {#snippet trailingActions()}
          <div class="flex items-center gap-2">
            {#if entry.record}
              {const summary = $derived(recordSummary(entry.record))}
              <span
                class="provenance"
                role="img"
                aria-label={`Win–loss record: ${summary.label}`}
              >
                {summary.text}
              </span>
            {/if}
            {#if onfavorite}
              <Button
                variant="quiet"
                size="icon-compact"
                class="size-11"
                aria-label="Favorite"
                aria-pressed={!!entry.favorite}
                title={entry.favorite
                  ? 'Remove from favorites'
                  : 'Add to favorites'}
                {disabled}
                onclick={() => onfavorite(entry)}
              >
                <Star
                  class="size-4 {entry.favorite ? 'fill-current' : ''}"
                  aria-hidden="true"
                />
              </Button>
            {/if}
            <Button
              variant="danger-quiet"
              size="icon-compact"
              class="size-11"
              aria-label={collection === 'saved'
                ? 'Delete team'
                : 'Remove from Wishlist'}
              title={collection === 'saved'
                ? 'Delete team'
                : 'Remove from Wishlist'}
              {disabled}
              data-swipe-left
              onclick={() => onremove(entry)}
            >
              <Trash2 class="size-4" aria-hidden="true" />
            </Button>
          </div>
        {/snippet}
        {#snippet swipeLeft()}
          <span>{collection === 'saved' ? 'Delete' : 'Remove'}</span>
          <Trash2 class="size-5" />
        {/snippet}
      </TeamCard>
    </li>
  {/each}
</ul>

<DropdownMenu.Root
  open={!!jump}
  onOpenChange={(open) => {
    if (!open) jump = null;
  }}
>
  <DropdownMenu.Portal>
    <DropdownMenu.Content
      customAnchor={jump?.anchor}
      side="bottom"
      align="end"
      sideOffset={8}
      onCloseAutoFocus={(event) => event.preventDefault()}
      class="surface popover-motion z-50 min-w-48 p-1 text-base-content shadow-lg outline-none"
    >
      <DropdownMenu.Item
        class="option-row"
        onSelect={() => {
          if (jump) void move(jump.entry, jump.direction, true);
        }}
      >
        {#if jump?.direction === 1}
          <ArrowDownToLine class="size-4" aria-hidden="true" />
          Move to bottom
        {:else}
          <ArrowUpToLine class="size-4" aria-hidden="true" />
          Move to top
        {/if}
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
