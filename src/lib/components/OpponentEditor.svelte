<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { onMount, tick, untrack } from 'svelte';
  import EvEditor from '#lib/components/EvEditor.svelte';
  import ItemIcon from '#lib/components/ItemIcon.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SectionNav from '#lib/components/SectionNav.svelte';
  import SetEditorDetails from '#lib/components/SetEditorDetails.svelte';
  import SetEditorMoves from '#lib/components/SetEditorMoves.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import { normalize, type Member, type Team } from '#lib/catalog.js';
  import { usageFor } from '#lib/catalog-runtime.svelte.js';
  import { replaceMove, type createOpponent } from '#lib/opponent.svelte.js';
  import { formChoices } from '#lib/pokemon-names.js';
  import { getMoveType, TYPE_COLORS, type PokemonType } from '#lib/types.js';
  import { catalogSuggestions } from '#lib/workbench.js';

  type Section = 'sets' | 'details' | 'spread' | 'moves';
  const SECTIONS: { id: Section; label: string }[] = [
    { id: 'sets', label: 'Sets' },
    { id: 'details', label: 'Details' },
    { id: 'spread', label: 'EVs' },
    { id: 'moves', label: 'Moves' },
  ];
  const ITEM_ROWS = 3;
  const MOVE_ROWS = 10;

  let {
    opponent,
    member,
    teams,
    currentRegulation,
    slot,
    onchangepokemon,
    onback,
  }: {
    opponent: ReturnType<typeof createOpponent>;
    member: Member;
    teams: Team[];
    currentRegulation: string;
    slot: number | null;
    onchangepokemon: () => void;
    onback: () => void;
  } = $props();
  let view = $state<Section>(untrack(() => (slot === null ? 'sets' : 'moves')));
  let finding = $state(untrack(() => slot));
  let moveType = $state<PokemonType | null>(null);
  let itemRows = $state(ITEM_ROWS);
  let moveRows = $state(MOVE_ROWS);
  let root = $state<HTMLElement>();
  let heading = $state<HTMLElement>();

  const pokemon = $derived(resolveBattleForm(member).pokemon);
  const suggestions = $derived(
    catalogSuggestions(
      member,
      teams,
      currentRegulation,
      [],
      undefined,
      undefined,
      [],
      usageFor(currentRegulation, member.pokemon)
    )
  );
  const otherItems = $derived(
    suggestions.items.filter(
      ({ value }) => normalize(value) !== normalize(member.item ?? '')
    )
  );
  const moves = $derived(
    Array.from({ length: 4 }, (_, index) => member.moves[index] ?? '')
  );
  const openMoves = $derived.by(() => {
    const held = moves
      .filter((move, index) => move && index !== finding)
      .map(normalize);
    return suggestions.moves.filter(
      ({ value }) =>
        (!moveType || getMoveType(value) === moveType) &&
        !held.includes(normalize(value))
    );
  });
  const moveTypes = $derived.by(() => {
    const found = new Set(
      suggestions.moves.map(({ value }) => getMoveType(value))
    );
    return (Object.keys(TYPE_COLORS) as PokemonType[]).filter((type) =>
      found.has(type)
    );
  });

  const toTop = () => root?.closest('.overflow-y-auto')?.scrollTo(0, 0);
  function find(index: number | null) {
    finding = index;
    moveType = null;
    moveRows = MOVE_ROWS;
  }
  function show(next: Section) {
    view = next;
    find(null);
    itemRows = ITEM_ROWS;
    toTop();
  }
  function setMove(index: number, move: string) {
    opponent.edit({ moves: replaceMove(member.moves, index, move) });
    if (finding === null) return;
    find(null);
    toTop();
  }

  onMount(async () => {
    toTop();
    heading?.focus({ preventScroll: true });
    if (slot === null) return;
    await tick();
    root
      ?.querySelectorAll('[data-move-row]')
      [slot]?.scrollIntoView({ block: 'start' });
  });
</script>

<div
  bind:this={root}
  class="enter-fade min-w-0 space-y-3 [&_[data-move-row]]:scroll-mt-32 phone-landscape:[&_[data-move-row]]:scroll-mt-2 [&_section]:scroll-mt-32 phone-landscape:[&_section]:scroll-mt-2"
>
  <div
    class="sticky -top-4 z-10 -mt-4 space-y-2 bg-base-100 pt-6 pb-2 phone-landscape:static phone-landscape:mt-0 phone-landscape:pt-0"
  >
    <div class="flex items-center gap-2">
      <Button variant="quiet" class="min-h-11" onclick={onback}>Back</Button>
      <h3
        bind:this={heading}
        tabindex="-1"
        class="flex min-w-0 flex-1 items-center gap-2 font-bold wrap-anywhere"
      >
        <PokemonSprite {pokemon} />
        <span class="min-w-0">{pokemon}</span>
      </h3>
    </div>
    <SectionNav sections={SECTIONS} {view} onswitch={show} />
  </div>
  {#if view === 'sets'}
    <button
      type="button"
      class="tap flex min-h-11 w-full items-center gap-2 px-2 text-start text-sm font-semibold"
      onclick={onchangepokemon}
    >
      <span class="min-w-0 flex-1">Change Pokémon</span>
      <ChevronRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
    </button>
    {#if opponent.items.length}
      <div class="space-y-1">
        <p class="term">Item</p>
        <div
          role="group"
          aria-label="Opposing item"
          class="grid grid-cols-6 gap-1"
        >
          {#each opponent.items as item (item)}
            <button
              type="button"
              class="tap grid min-h-11 min-w-0 place-items-center"
              aria-label="Use {item} set"
              aria-pressed={normalize(item) === normalize(member.item ?? '')}
              title={item}
              onclick={() => opponent.useItem(item)}
            >
              <ItemIcon {item} size={24} />
            </button>
          {/each}
        </div>
      </div>
    {/if}
    {#if opponent.builds.length}
      <div>
        <p class="term">Common builds</p>
        <SuggestionList
          id="matchup-build"
          label="Opposing build suggestions"
          count={opponent.builds.length}
        >
          {#each opponent.builds as option, index (index)}
            <SuggestionRow
              label={'Use build ' + (index + 1)}
              selected={index === opponent.buildIndex}
              onclick={() => opponent.useBuild(index)}
            >
              <span class="min-w-0 flex-1 py-1.5">
                {option.item} · {option.ability} · {Math.round(
                  option.share * 100
                )}%
                <span class="provenance mt-0.5 block">
                  {option.moves.join(' · ')}
                </span>
              </span>
            </SuggestionRow>
          {/each}
        </SuggestionList>
      </div>
    {/if}
    {#if opponent.note}
      <p class="provenance first-letter:uppercase">{opponent.note}</p>
    {/if}
  {:else if view === 'details'}
    <SetEditorDetails
      item={member.item ?? ''}
      ability={member.ability ?? ''}
      items={suggestions.items}
      filteredItems={otherItems.slice(0, itemRows)}
      filteredAbilities={suggestions.abilities}
      hasMoreItems={otherItems.length > itemRows}
      hasMoreAbilities={false}
      onshowmoreitems={() => (itemRows += 5)}
      onshowmoreabilities={() => {}}
      error=""
      errorField={null}
      onitemchange={(item) => {
        opponent.edit({ item: item || null });
        itemRows = ITEM_ROWS;
      }}
      oncommit={() => (document.activeElement as HTMLElement | null)?.blur()}
      onabilitychange={(ability) => opponent.edit({ ability: ability || null })}
      forms={formChoices(member.pokemon)}
      onformchange={(form) => opponent.edit({ pokemon: form })}
    />
  {:else if view === 'spread'}
    <EvEditor
      member={{ ...member, pokemon }}
      {teams}
      {currentRegulation}
      teammates={[]}
      natureSuggestions={suggestions.natures}
      onspreaddraft={(spread) => opponent.edit({ spread: spread || null })}
      onspreadchange={async (spread, nature) => {
        opponent.edit({ spread, ...(nature ? { nature } : {}) });
        return true;
      }}
      onnaturechange={(nature) => opponent.edit({ nature: nature || null })}
    />
  {:else}
    <SetEditorMoves
      pokemon={member.pokemon}
      {teams}
      {currentRegulation}
      {moves}
      {finding}
      moveNames={openMoves.map(({ value }) => value)}
      ranked={suggestions.moves.map(({ value }) => value)}
      moveOptions={openMoves.slice(0, moveRows)}
      hasMore={openMoves.length > moveRows}
      onshowmore={() => (moveRows += 5)}
      error=""
      errorField={null}
      onfind={find}
      onchoose={setMove}
      onclear={(index) => setMove(index, '')}
      {moveTypes}
      {moveType}
      ontype={(type) => {
        moveType = moveType === type ? null : type;
        moveRows = MOVE_ROWS;
      }}
    />
  {/if}
</div>
