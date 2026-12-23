<script lang="ts">
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TypeMark from '#lib/components/TypeMark.svelte';
  import { getMoveType, typeFill } from '#lib/types.js';

  let {
    moves,
    options,
    slot,
    onslot,
    onchoose,
  }: {
    moves: string[];
    options: string[];
    slot: number | null;
    onslot: (slot: number | null) => void;
    onchoose: (index: number, move: string) => void;
  } = $props();
  let visible = $state(5);
  const slots = $derived(
    Array.from({ length: 4 }, (_, index) => moves[index] ?? '')
  );
</script>

<div>
  <div role="group" aria-label="Opposing moves" class="grid grid-cols-2 gap-1">
    {#each slots as move, index (index)}
      {@const type = getMoveType(move)}
      <button
        type="button"
        class="flex min-h-11 min-w-0 items-center gap-2 rounded-field px-2.5 py-1.5 text-start text-sm leading-tight font-semibold {slot ===
        index
          ? 'inset-ring-2 inset-ring-primary'
          : ''}"
        style={typeFill(type)}
        aria-pressed={slot === index}
        aria-label={move
          ? `Change opposing move ${index + 1}: ${move}`
          : `Choose opposing move ${index + 1}`}
        onclick={() => {
          visible = 5;
          onslot(slot === index ? null : index);
        }}
      >
        <TypeMark {type} size="md" />
        <span
          class="min-w-0 wrap-break-word {move ? '' : 'text-base-content/70'}"
        >
          {move || `Move ${index + 1}`}
        </span>
      </button>
    {/each}
  </div>
  {#if slot !== null}
    <div class="mt-2">
      {#key slot}
        <PokemonPicker
          kind="move"
          {options}
          onselect={(move) => onchoose(slot, move)}
          label="Find an opposing move"
          placeholder="Find a move…"
          empty="No matching moves."
          portal={false}
        />
      {/key}
      <SuggestionList
        id="matchup-moves"
        label="Opposing move suggestions"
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
            onclick={() => onchoose(slot, move)}
          />
        {/each}
      </SuggestionList>
    </div>
  {/if}
</div>
