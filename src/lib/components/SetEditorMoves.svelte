<script lang="ts">
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TypeBadge from '#lib/components/TypeBadge.svelte';
  import TypeMark from '#lib/components/TypeMark.svelte';
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { moveSummary } from '#lib/battle-forms.js';
  import type { Team } from '#lib/catalog.js';
  import { moveSwapSlots } from '#lib/move-swaps.js';
  import type { CatalogSuggestion } from '#lib/workbench.js';
  import {
    getMoveType,
    TYPE_COLORS,
    typeFill,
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
    onpick,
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
    onpick: (value: string) => void;
    onchoose: (index: number, option: CatalogSuggestion) => void;
    onclear: (index: number) => void;
    moveTypes: PokemonType[];
    moveType: PokemonType | null;
    ontype: (type: PokemonType) => void;
  } = $props();
  const swapSlots = $derived(
    finding === null
      ? moveSwapSlots(
          pokemon,
          moves,
          moveOptions.map(({ value }) => value),
          teams
        )
      : []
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
  {#if finding !== null}
    {@const slot = finding}
    <div class="flex min-w-0 items-center gap-2">
      <Button
        variant="quiet"
        onpointerdown={(event) => event.preventDefault()}
        onclick={() => onfind(null)}
      >
        Back
      </Button>
      <p class="term min-w-0 flex-1 truncate" aria-live="polite">
        {moves[slot] ? `Replacing ${moves[slot]}` : `Choosing move ${slot + 1}`}
      </p>
      {#if moves[slot]}
        <Button
          variant="quiet"
          onpointerdown={(event) => event.preventDefault()}
          onclick={() => onclear(slot)}
        >
          Remove
        </Button>
      {/if}
    </div>
    <PokemonPicker
      kind="move"
      options={moveNames}
      onselect={onpick}
      label={`Find a move for slot ${slot + 1}`}
      placeholder="Find a move…"
      empty="No matching moves."
      portal={false}
    />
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
  {:else}
    <div class="grid grid-cols-2 gap-2.5">
      {#each moves as move, index (index)}
        {@const type = getMoveType(move)}
        {@const summary = move ? moveSummary(move) : ''}
        <button
          type="button"
          id={`set-move-${index + 1}`}
          class="flex min-h-20 min-w-0 items-center gap-1.5 rounded-field px-2.5 py-3 text-start text-base-content"
          style={typeFill(type)}
          aria-label={move
            ? `Change move ${index + 1}: ${move}`
            : `Choose move ${index + 1}`}
          onclick={() => onfind(index)}
        >
          <TypeMark {type} size="lg" />
          <span class="grid min-w-0 gap-0.5">
            <span
              class="line-clamp-2 min-w-0 text-body leading-tight font-semibold wrap-break-word {move
                ? ''
                : 'text-base-content/60'}"
            >
              {move || `Move ${index + 1}`}
            </span>
            {#if summary}
              <span
                class="truncate text-tiny leading-tight text-base-content/70"
              >
                {summary}
              </span>
            {/if}
          </span>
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
  <div
    class="grid gap-1 phone-landscape:col-start-2 phone-landscape:row-span-4 phone-landscape:row-start-1"
  >
    {#if finding === null}
      <p class="term">
        {moves.some((move) => !move) ? 'Suggested moves' : 'Suggested swaps'}
      </p>
    {/if}
    <SuggestionList
      id="set-move-suggestions"
      label={finding === null
        ? 'Suggested move swaps'
        : `Move ${finding + 1} suggestions`}
      count={moveOptions.length}
      class={finding === null ? 'grid gap-2 divide-y-0' : ''}
      {hasMore}
      {onshowmore}
    >
      {#each moveOptions as option, index (option.value)}
        {#if finding === null}
          {@const slot = swapSlots[index]}
          {@const old = moves[slot]}
          {@const oldType = getMoveType(old)}
          {@const newType = getMoveType(option.value)}
          {@const tags = [moveSummary(option.value), ...sources(option)]
            .filter(Boolean)
            .join(' · ')}
          <li>
            <button
              type="button"
              class="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1.5 text-start text-base-content"
              aria-label={old
                ? `Replace ${old} with ${option.value}`
                : `Add ${option.value} as move ${slot + 1}`}
              onpointerdown={(event) => event.preventDefault()}
              onclick={() => onchoose(slot, option)}
            >
              <span
                class="flex min-h-11 min-w-0 items-center gap-2 rounded-field px-2.5 py-1"
                style={typeFill(oldType)}
              >
                <TypeMark type={oldType} size="md" />
                <span
                  class="line-clamp-2 min-w-0 text-sm leading-tight font-semibold wrap-break-word"
                >
                  {old || `Move ${slot + 1}`}
                </span>
              </span>
              <ArrowRight
                class="size-4 shrink-0 self-center text-base-content/60"
                aria-hidden="true"
              />
              <span
                class="flex min-h-11 min-w-0 items-center gap-2 rounded-field px-2.5 py-1"
                style={typeFill(newType)}
              >
                <TypeMark type={newType} size="md" />
                <span class="grid min-w-0 gap-0.5">
                  <span
                    class="line-clamp-2 text-sm leading-tight font-semibold wrap-break-word"
                  >
                    {option.value}
                  </span>
                  {#if tags}
                    <span
                      class="truncate text-tiny leading-tight text-base-content/70"
                    >
                      {tags}
                    </span>
                  {/if}
                </span>
              </span>
            </button>
          </li>
        {:else}
          {@const slot = finding}
          <SuggestionRow
            label={`Use ${option.value}${option.inGame ? ' in-game' : option.favorite ? ' favorite' : ''}`}
            glyph={{ kind: 'move', value: option.value }}
            primary={option.value}
            secondary={[moveSummary(option.value), ...sources(option)]
              .filter(Boolean)
              .join(' · ')}
            onclick={() => onchoose(slot, option)}
          />
        {/if}
      {/each}
    </SuggestionList>
  </div>
</section>
