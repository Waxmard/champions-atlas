<script lang="ts">
  import X from '@lucide/svelte/icons/x';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TypeMark from '#lib/components/TypeMark.svelte';
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import type { CatalogSuggestion } from '#lib/workbench.js';
  import { getMoveType, TYPE_COLORS, type PokemonType } from '#lib/types.js';
  let {
    moves,
    activeMoveSlot,
    moveNames,
    moveOptions,
    hasMore = false,
    onshowmore,
    error,
    errorField,
    onselect,
    onpick,
    onchoose,
    onclear,
    moveTypes,
    moveType,
    ontype,
  }: {
    moves: string[];
    activeMoveSlot: number;
    moveNames: string[];
    moveOptions: CatalogSuggestion[];
    hasMore?: boolean;
    onshowmore?: () => void;
    error: string;
    errorField: EditableSetField | null;
    onselect: (index: number) => void;
    onpick: (value: string) => void;
    onchoose: (option: CatalogSuggestion) => void;
    onclear: (index: number) => void;
    moveTypes: PokemonType[];
    moveType: PokemonType | null;
    ontype: (type: PokemonType) => void;
  } = $props();
</script>

<section aria-label="Moves" class="enter-fade grid gap-4">
  <div class="grid gap-1.5">
    <p class="term" aria-live="polite">
      {moves[activeMoveSlot]
        ? `Replacing ${moves[activeMoveSlot]}`
        : `Choosing move ${activeMoveSlot + 1}`}
    </p>
    <PokemonPicker
      options={moveNames}
      onselect={onpick}
      label={`Find a move for slot ${activeMoveSlot + 1}`}
      placeholder="Find a move…"
      empty="No matching moves."
      portal={false}
    >
      {#snippet row(move)}
        <span class="flex min-w-0 items-center gap-2">
          <TypeMark type={getMoveType(move)} size="md" />
          <span class="truncate">{move}</span>
        </span>
      {/snippet}
    </PokemonPicker>
  </div>
  <div class="grid grid-cols-2 gap-2">
    {#each moves as move, index (index)}
      {@const type = getMoveType(move)}
      <div
        class="type-tile flex min-h-11 min-w-0 items-center"
        style:--tile-tint={type ? TYPE_COLORS[type] : undefined}
        data-active={index === activeMoveSlot || undefined}
      >
        <button
          type="button"
          id={`set-move-${index + 1}`}
          class="flex min-h-11 min-w-0 grow items-center gap-2 px-2.5 py-1 text-start"
          aria-pressed={index === activeMoveSlot}
          aria-label={`Select move ${index + 1}${move ? `: ${move}` : ''}`}
          onclick={() => onselect(index)}
        >
          <TypeMark {type} size="md" />
          <span
            class="line-clamp-2 min-w-0 text-detail leading-tight font-semibold wrap-break-word {move
              ? ''
              : 'text-base-content/60'}">{move || `Move ${index + 1}`}</span
          >
        </button>
        {#if move}
          <Button
            variant="quiet"
            size="icon-compact"
            class="me-1 size-7 shrink-0 p-0 max-md:size-7"
            aria-label={`Clear move ${index + 1}`}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => onclear(index)}><X class="size-3.5" /></Button
          >
        {/if}
      </div>
    {/each}
  </div>
  {#if moveTypes.length > 1}
    <div
      role="group"
      aria-label="Filter moves by type"
      class="flex flex-wrap gap-1.5"
    >
      {#each moveTypes as type (type)}
        <button
          type="button"
          class="type-tile grid size-9 place-items-center rounded-full"
          style:--tile-tint={TYPE_COLORS[type]}
          data-active={type === moveType || undefined}
          aria-pressed={type === moveType}
          aria-label={`Show only ${type} moves`}
          onpointerdown={(event) => event.preventDefault()}
          onclick={() => ontype(type)}
        >
          <TypeMark {type} size="md" />
        </button>
      {/each}
    </div>
  {/if}
  {#if error && errorField === 'moves'}
    <p
      role="alert"
      tabindex="-1"
      class="text-body leading-relaxed"
      style="color: var(--color-error-content)"
    >
      {error}
    </p>
  {/if}
  <SuggestionList
    id="set-move-suggestions"
    label={`Move ${activeMoveSlot + 1} suggestions`}
    count={moveOptions.length}
    {hasMore}
    {onshowmore}
  >
    {#each moveOptions as option (option.value)}
      <SuggestionRow
        label={`Use ${option.value}${option.inGame ? ' in-game' : option.favorite ? ' favorite' : ''}`}
        glyph={{ kind: 'move', value: option.value }}
        primary={option.value}
        secondary={[
          option.original ? 'Original' : '',
          option.inGame ? 'In-game' : '',
          option.favorite ? 'Favorite' : '',
          option.totalCount === 0 &&
          !option.original &&
          !option.inGame &&
          !option.favorite
            ? 'Movepool'
            : '',
        ]
          .filter(Boolean)
          .join(' · ')}
        onclick={() => onchoose(option)}
      />
    {/each}
  </SuggestionList>
</section>
