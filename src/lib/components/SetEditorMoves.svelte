<script lang="ts">
  import ArrowRightLeft from '@lucide/svelte/icons/arrow-right-left';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TypeBadge from '#lib/components/TypeBadge.svelte';
  import TypeMark from '#lib/components/TypeMark.svelte';
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import type { Team } from '#lib/catalog.js';
  import { topMoveSwaps } from '#lib/move-swaps.js';
  import type { CatalogSuggestion } from '#lib/workbench.js';
  import {
    getMoveType,
    TYPE_COLORS,
    typeFill,
    typeRowWash,
    type PokemonType,
  } from '#lib/types.js';
  let {
    pokemon,
    teams,
    moves,
    finding,
    moveNames,
    moveOptions,
    hasMore = false,
    onshowmore,
    error,
    errorField,
    onfind,
    onchoose,
    onclear,
    moveTypes,
    moveType,
    ontype,
  }: {
    pokemon: string;
    teams: Team[];
    moves: string[];
    finding: number | null;
    moveNames: string[];
    moveOptions: CatalogSuggestion[];
    hasMore?: boolean;
    onshowmore?: () => void;
    error: string;
    errorField: EditableSetField | null;
    onfind: (index: number | null) => void;
    onchoose: (index: number, value: string) => void;
    onclear: (index: number) => void;
    moveTypes: PokemonType[];
    moveType: PokemonType | null;
    ontype: (type: PokemonType) => void;
  } = $props();
  const swaps = $derived(
    finding === null ? topMoveSwaps(pokemon, moves, moveNames, teams) : []
  );
  const sources = (option: CatalogSuggestion) =>
    [
      option.original ? 'Original' : '',
      option.inGame ? 'In-game' : '',
      option.favorite ? 'Favorite' : '',
      option.totalCount === 0 &&
      !option.original &&
      !option.inGame &&
      !option.favorite
        ? 'Movepool'
        : '',
    ].filter(Boolean);
</script>

<section
  aria-label="Moves"
  class="enter-fade grid gap-4 phone-landscape:grid-cols-2 phone-landscape:items-start phone-landscape:gap-x-3 phone-landscape:gap-y-2"
>
  <div
    class="grid grid-cols-2 gap-2 {finding === null
      ? 'phone-landscape:col-span-2 phone-landscape:grid-cols-4'
      : ''}"
  >
    {#each moves as move, index (index)}
      {@const type = getMoveType(move)}
      {@const swap = swaps[index]}
      <div class="grid min-w-0 content-start">
        <div
          class="flex min-h-11 min-w-0 items-center rounded-field {finding ===
          index
            ? 'inset-ring-2 inset-ring-primary'
            : ''}"
          style={typeFill(type)}
        >
          <button
            type="button"
            id={`set-move-${index + 1}`}
            class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-field px-2.5 py-1 text-start text-base-content"
            aria-pressed={finding === index}
            aria-label={move
              ? `Change move ${index + 1}: ${move}`
              : `Choose move ${index + 1}`}
            onclick={() => onfind(finding === index ? null : index)}
          >
            <TypeMark {type} size="md" />
            <span
              class="line-clamp-2 min-w-0 text-sm leading-tight font-semibold wrap-break-word {move
                ? ''
                : 'text-base-content/60'}"
            >
              {move || `Move ${index + 1}`}
            </span>
          </button>
          {#if finding === index && move}
            <Button
              variant="quiet"
              size="icon-compact"
              class="hit-area me-1 size-7 shrink-0 p-0 max-md:size-7"
              aria-label={`Clear move ${index + 1}`}
              onpointerdown={(event) => event.preventDefault()}
              onclick={() => onclear(index)}
            >
              <X class="size-4" />
            </Button>
          {/if}
        </div>
        {#if swap}
          <button
            type="button"
            class="mx-1.5 flex min-h-11 min-w-0 items-center gap-1.5 rounded-b-field border border-t-0 border-dashed border-base-300 px-2 py-1 text-start text-detail leading-tight font-semibold text-base-content"
            style:background-image={typeRowWash(getMoveType(swap))}
            aria-label={move
              ? `Replace ${move} with ${swap}`
              : `Add ${swap} as move ${index + 1}`}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => onchoose(index, swap)}
          >
            {#if move}
              <ArrowRightLeft
                class="size-3.5 shrink-0 text-base-content/60"
                aria-hidden="true"
              />
            {:else}
              <Plus
                class="size-3.5 shrink-0 text-base-content/60"
                aria-hidden="true"
              />
            {/if}
            <span class="line-clamp-2 min-w-0 wrap-break-word">{swap}</span>
          </button>
        {/if}
      </div>
    {/each}
  </div>
  {#if finding !== null}
    {@const slot = finding}
    {#key slot}
      <PokemonPicker
        kind="move"
        options={moveNames}
        onselect={(value) => onchoose(slot, value)}
        label={`Find a move for slot ${slot + 1}`}
        placeholder="Find a move…"
        empty="No matching moves."
        portal={false}
      />
    {/key}
    {#if moveTypes.length > 1}
      <div
        role="group"
        aria-label="Filter moves by type"
        class="flex flex-wrap gap-2 phone-landscape:gap-1.5"
      >
        {#each moveTypes as type (type)}
          <button
            type="button"
            class="type-tile grid size-11 place-items-center rounded-full phone-landscape:size-10"
            style:--tile-tint={TYPE_COLORS[type]}
            data-active={type === moveType || undefined}
            aria-pressed={type === moveType}
            aria-label={`Show only ${type} moves`}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => ontype(type)}
          >
            <TypeBadge {type} size="lg" />
          </button>
        {/each}
      </div>
    {/if}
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
  {#if finding !== null}
    {@const slot = finding}
    <div
      class="grid gap-1 phone-landscape:col-start-2 phone-landscape:row-span-4 phone-landscape:row-start-1"
    >
      <SuggestionList
        id="set-move-suggestions"
        label={`Move ${slot + 1} suggestions`}
        count={moveOptions.length}
        {hasMore}
        {onshowmore}
      >
        {#each moveOptions as option (option.value)}
          <SuggestionRow
            label={`Use ${option.value}${option.inGame ? ' in-game' : option.favorite ? ' favorite' : ''}`}
            glyph={{ kind: 'move', value: option.value }}
            primary={option.value}
            secondary={sources(option).join(' · ')}
            onclick={() => onchoose(slot, option.value)}
          />
        {/each}
      </SuggestionList>
    </div>
  {/if}
</section>
