<script lang="ts">
  import { cellTones } from '#lib/components/MatchupColumns.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TypeMark from '#lib/components/TypeMark.svelte';
  import type { MatchupCell } from '#lib/matchups.js';
  import { getMoveType, TYPE_COLORS } from '#lib/types.js';

  let {
    side,
    moves,
    cells,
    options = [],
    openSlot = null,
    onslot,
    onchoose,
  }: {
    side: 'opposing' | 'your';
    moves: string[];
    cells: (MatchupCell | undefined)[];
    options?: string[];
    openSlot?: number | null;
    onslot: (openSlot: number | null) => void;
    onchoose?: (index: number, move: string) => void;
  } = $props();
  const id = $props.id();
  let visible = $state(5);
  const slots = $derived(
    Array.from({ length: 4 }, (_, index) => moves[index] ?? '')
  );
</script>

<div>
  <div
    role="group"
    aria-label={side === 'your' ? 'Your moves' : 'Opposing moves'}
    class="grid gap-1"
  >
    {#each slots as move, index (index)}
      {const type = $derived(getMoveType(move))}
      {const cell = $derived(cells[index])}
      <button
        type="button"
        class="{openSlot === index
          ? 'tap'
          : 'type-tile'} flex min-h-11 w-full items-center gap-2.5 px-3 py-1.5 text-start text-sm"
        style:--tile-tint={type ? TYPE_COLORS[type] : 'var(--color-primary)'}
        aria-pressed={side === 'your' ? openSlot === index : undefined}
        aria-label={move
          ? `${side === 'your' ? 'Change' : 'Edit'} ${side} move ${index + 1}: ${move}`
          : `Choose ${side} move ${index + 1}`}
        aria-describedby={move ? `${id}-${index}` : undefined}
        onclick={() => {
          visible = 5;
          onslot(openSlot === index ? null : index);
        }}
      >
        <TypeMark {type} size="md" />
        <span
          id="{id}-{index}"
          class="flex min-w-0 flex-1 items-center gap-2 {move
            ? ''
            : 'text-base-content/70'}"
        >
          <span class="min-w-0 flex-1">
            <span class="block font-semibold wrap-break-word">
              {move || `Move ${index + 1}`}
            </span>
            {#if move}
              <span class="provenance block">
                {cell ? [cell.outcome, ...cell.tags].join(' · ') : 'No damage'}
              </span>
            {/if}
          </span>
          {#if cell}
            <span
              class="shrink-0 text-body font-bold tabular-nums {cellTones[
                cell.tone
              ]}"
            >
              {cell.damage}
            </span>
          {/if}
        </span>
      </button>
    {/each}
  </div>
  {#if openSlot !== null}
    <div class="mt-2">
      {#key openSlot}
        <PokemonPicker
          kind="move"
          {options}
          onselect={(move) => onchoose?.(openSlot, move)}
          label="Find a move for your Pokémon"
          placeholder="Find a move…"
          empty="No matching moves."
          portal={false}
        />
      {/key}
      <SuggestionList
        id="matchup-moves"
        label="Your move suggestions"
        count={options.length}
        empty="No matching moves."
        hasMore={options.length > visible}
        onshowmore={() => (visible += 5)}
      >
        {#each options.slice(0, visible) as move (move)}
          <SuggestionRow
            label={'Use ' + move}
            glyph={{ kind: 'move', value: move }}
            primary={move}
            onclick={() => onchoose?.(openSlot, move)}
          />
        {/each}
      </SuggestionList>
    </div>
  {/if}
</div>
