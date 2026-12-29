<script lang="ts">
  import ArrowRightLeft from '@lucide/svelte/icons/arrow-right-left';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import { tick } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TypeBadge from '#lib/components/TypeBadge.svelte';
  import TypeMark from '#lib/components/TypeMark.svelte';
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { normalize, type Team } from '#lib/catalog.js';
  import { moveShares, swapKeeper, topMoveSwaps } from '#lib/move-swaps.js';
  import { dur } from '#lib/motion.js';
  import { effectText } from '#lib/movepools.js';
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
    currentRegulation,
    moves,
    finding,
    moveNames,
    ranked,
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
    currentRegulation: string;
    moves: string[];
    finding: number | null;
    moveNames: string[];
    ranked: string[];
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
  const keep = swapKeeper();
  const open = $derived(
    ranked.filter(
      (name) => !moves.some((move) => normalize(move) === normalize(name))
    )
  );
  const swaps = $derived(
    keep(
      moves,
      topMoveSwaps(pokemon, moves, open, teams, currentRegulation),
      open
    )
  );
  const shares = $derived.by(() => {
    const names = [...moves, ...swaps].filter(Boolean);
    const values = moveShares(pokemon, names, teams, currentRegulation);
    return new Map(
      names.map((name, index) => [name, Math.round(values[index] * 100)])
    );
  });
  async function toggle(index: number, row: HTMLElement | null) {
    const opening = finding !== index;
    onfind(opening ? index : null);
    if (!opening) return;
    await tick();
    row?.scrollIntoView({
      block: 'start',
      behavior: dur(1) ? 'smooth' : 'instant',
    });
  }
  const sources = (option: CatalogSuggestion) =>
    [
      option.original ? 'Original' : '',
      option.inGame ? 'In-game' : '',
      option.favorite ? 'Favorite' : '',
    ].filter(Boolean);
</script>

{#snippet label(name: string, placeholder: string, size: string, from: number)}
  {const share = $derived(shares.get(name))}
  {const text = $derived(effectText('move', name))}
  {#key name}
    <span
      class="grid min-w-0 flex-1 gap-0.5"
      in:fly={{ y: from, duration: dur(220) }}
    >
      <span class="flex min-w-0 items-baseline gap-2">
        <span
          class="line-clamp-2 min-w-0 flex-1 {size} leading-tight font-semibold wrap-break-word {name
            ? ''
            : 'text-base-content/70'}"
        >
          {name || placeholder}
        </span>
        {#if share}
          <span class="shrink-0 text-tiny font-normal text-base-content/70">
            {share}% of sets
          </span>
        {/if}
      </span>
      {#if text}
        <span class="text-tiny leading-tight font-normal text-base-content/70">
          {text}
        </span>
      {/if}
    </span>
  {/key}
{/snippet}

<section aria-label="Moves" class="enter-fade grid gap-4">
  <div
    class="grid gap-4 phone-landscape:grid-cols-2 phone-landscape:items-start phone-landscape:gap-2"
  >
    {#each moves as move, index (index)}
      {const type = $derived(getMoveType(move))}
      {const swap = $derived(swaps[index])}
      <div
        data-move-row
        class="grid min-w-0 scroll-mt-2 content-start {finding === index
          ? 'phone-landscape:col-span-2'
          : ''}"
      >
        <div
          class="flex min-h-11 min-w-0 items-center rounded-field {finding ===
          index
            ? 'border border-transparent bg-primary/18'
            : ''}"
          style={finding === index ? undefined : typeFill(type)}
        >
          <button
            type="button"
            id={`set-move-${index + 1}`}
            class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-field px-2.5 py-2.5 text-start text-base-content phone-landscape:py-1.5"
            aria-pressed={finding === index}
            aria-label={move
              ? `Change move ${index + 1}: ${move}`
              : `Choose move ${index + 1}`}
            onclick={(event) =>
              toggle(
                index,
                event.currentTarget.closest<HTMLElement>('[data-move-row]')
              )}
          >
            <TypeMark {type} size="md" />
            {@render label(move, `Move ${index + 1}`, 'text-sm', 12)}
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
            class="mx-1.5 flex min-h-11 min-w-0 items-center gap-1.5 rounded-b-field border border-t-0 border-dashed border-base-300 px-2 py-2 text-start text-detail leading-tight font-semibold text-base-content phone-landscape:py-1.5"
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
            {@render label(swap, '', 'text-detail', -12)}
          </button>
        {/if}
        {#if finding === index}
          <div class="mt-3 mb-2 grid gap-4" in:fade={{ duration: dur(150) }}>
            <div>
              <Button
                variant="quiet"
                onpointerdown={(event) => event.preventDefault()}
                onclick={() => onfind(null)}
              >
                Back
              </Button>
            </div>
            <PokemonPicker
              kind="move"
              options={moveNames}
              onselect={(value) => onchoose(index, value)}
              label={`Find a move for slot ${index + 1}`}
              placeholder="Find a move…"
              empty="No matching moves."
              effect={(name) => effectText('move', name)}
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
            <SuggestionList
              id="set-move-suggestions"
              label={`Move ${index + 1} suggestions`}
              count={moveOptions.length}
              {hasMore}
              {onshowmore}
            >
              {#each moveOptions as option (option.value)}
                <SuggestionRow
                  label={`Use ${option.value}${option.inGame ? ' in-game' : option.favorite ? ' favorite' : ''}`}
                  glyph={{ kind: 'move', value: option.value }}
                  primary={option.value}
                  effect={effectText('move', option.value)}
                  secondary={sources(option).join(' · ')}
                  onclick={() => onchoose(index, option.value)}
                />
              {/each}
            </SuggestionList>
          </div>
        {/if}
      </div>
    {/each}
  </div>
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
</section>
