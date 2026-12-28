<script lang="ts">
  import { cellTones } from '#lib/components/BenchmarkColumns.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TypeMark from '#lib/components/TypeMark.svelte';
  import type { MatchupCell } from '#lib/matchups.js';
  import { getMoveType, typeFill, typeRowWash } from '#lib/types.js';

  let {
    side,
    moves,
    cells,
    options,
    openSlot,
    onslot,
    onchoose,
  }: {
    side: 'opposing' | 'your';
    moves: string[];
    cells?: (MatchupCell | undefined)[];
    options: string[];
    openSlot: number | null;
    onslot: (openSlot: number | null) => void;
    onchoose: (index: number, move: string) => void;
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
    class="grid gap-1 {cells ? 'grid-cols-1' : 'grid-cols-2'}"
  >
    {#each slots as move, index (index)}
      {@const type = getMoveType(move)}
      {@const cell = cells?.[index]}
      <button
        type="button"
        class="{cells
          ? 'option-row surface w-full py-1.5'
          : 'flex min-h-11 min-w-0 items-center gap-2 rounded-field px-2.5 py-1.5 text-start text-sm leading-tight font-semibold'} {openSlot ===
        index
          ? 'inset-ring-2 inset-ring-primary'
          : ''}"
        style={cells
          ? type && `background-image: ${typeRowWash(type)}`
          : typeFill(type)}
        aria-pressed={openSlot === index}
        aria-label={move
          ? `Change ${side} move ${index + 1}: ${move}`
          : `Choose ${side} move ${index + 1}`}
        aria-describedby={cells && move ? `${id}-${index}` : undefined}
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
            {#if cells && move}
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
          onselect={(move) => onchoose(openSlot, move)}
          label={side === 'your'
            ? 'Find a move for your Pokémon'
            : 'Find an opposing move'}
          placeholder="Find a move…"
          empty="No matching moves."
          portal={false}
        />
      {/key}
      <SuggestionList
        id="matchup-moves"
        label="{side} move suggestions"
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
            onclick={() => onchoose(openSlot, move)}
          />
        {/each}
      </SuggestionList>
    </div>
  {/if}
</div>
