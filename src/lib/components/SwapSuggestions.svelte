<script lang="ts">
  import { tick } from 'svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SetPreview from '#lib/components/SetPreview.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { regulationLabel, type Member, type Team } from '#lib/catalog.js';
  import { ladderFor, ladderSpreadsFor } from '#lib/catalog-runtime.svelte.js';
  import {
    swapSuggestions,
    type SwapSuggestion,
  } from '#lib/swap-suggestions.js';
  import { swapIdeas, swapTargets } from '#lib/swap-ideas.js';
  import type { SavedTeam } from '#lib/workbench.js';

  interface Props {
    members: Member[];
    teams: Team[];
    currentRegulation: string;
    favoriteTeams?: SavedTeam[];
    disabled: boolean;
    onapply: (slot: number, member: Member) => Promise<boolean>;
  }

  let {
    members,
    teams,
    currentRegulation,
    favoriteTeams = [],
    disabled,
    onapply,
  }: Props = $props();
  let query = $state('');
  let visibleCount = $state(4);
  let preview = $state.raw<SwapSuggestion | null>(null);
  let list = $state<HTMLDivElement>();
  let listScroll = 0;
  const regulation = $derived(regulationLabel(currentRegulation));
  const ladderRegulation = $derived(
    regulationLabel(ladderSpreadsFor().regulation)
  );
  const ideas = $derived(
    swapIdeas(
      members,
      teams,
      currentRegulation,
      4,
      favoriteTeams,
      ladderFor(currentRegulation),
      true
    )
  );
  const searched = $derived(
    query
      ? swapSuggestions(members, teams, currentRegulation, query, favoriteTeams)
      : []
  );
  const options = $derived(
    swapTargets(members, teams, currentRegulation, favoriteTeams)
  );
  const swapRowKey = (row: SwapSuggestion) =>
    `${row.slot}:${row.favorite ? 'fav:' + (row.favoriteTeamName ?? '') : 'cat'}:${row.pokemon}:${row.member.item ?? ''}:${row.member.ability ?? ''}:${row.member.nature ?? ''}:${row.member.spread ?? ''}:${row.member.moves.join(',')}`;
  const headline = (row: SwapSuggestion) =>
    [
      `Replaces ${members[row.slot]?.pokemon ?? `slot ${row.slot + 1}`}`,
      row.favorite
        ? row.favoriteTeamName
          ? `Favorite (${row.favoriteTeamName})`
          : 'Favorite'
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
  let opener: HTMLElement | null = null;
  function openPreview(event: MouseEvent, row: SwapSuggestion) {
    opener = event.currentTarget as HTMLElement;
    listScroll = list?.parentElement?.scrollTop ?? 0;
    preview = row;
  }
  function closePreview() {
    const scroller = list?.parentElement;
    preview = null;
    void tick().then(() => {
      if (scroller) scroller.scrollTop = listScroll;
      opener?.focus({ preventScroll: true });
    });
  }
  export const previewing = () => preview !== null;
  export function applyPreview() {
    if (preview) void onapply(preview.slot, $state.snapshot(preview.member));
  }
</script>

{#snippet swapRow(row: SwapSuggestion)}
  <SuggestionRow
    label={`Preview ${row.member.pokemon} set for slot ${row.slot + 1}`}
    glyph={{ kind: 'pokemon', value: row.member.pokemon }}
    primary={row.member.pokemon}
    secondary={headline(row)}
    tertiary={[row.member.item, row.member.ability, row.member.nature]
      .filter(Boolean)
      .join(' · ') || 'No item, ability, or nature listed'}
    {disabled}
    onclick={(event) => openPreview(event, row)}
  />
{/snippet}

{#if preview}
  <SetPreview
    title={headline(preview)}
    member={preview.member}
    onback={closePreview}
  />
{/if}

<div bind:this={list} hidden={!!preview} class="enter-fade min-w-0 space-y-2">
  {#if ideas.length || searched.length}
    <p class="provenance max-w-[68ch]">
      Suggestions are built from catalog teams{ladderFor(currentRegulation)
        ? ` and ${ladderRegulation} ladder pairings`
        : ''}. Tap one to preview the whole set before applying it.
    </p>
  {/if}
  {#if disabled}
    <p class="provenance">Finish editing or fix team text to apply a swap.</p>
  {/if}
  <SuggestionList
    id="swap-suggestions"
    label="Suggested swaps"
    count={ideas.length}
    empty="No catalog team or ladder pairing fits this team yet. Pick a specific Pokémon below."
    hasMore={ideas.length > visibleCount}
    onshowmore={() => (visibleCount += 5)}
    class="phone-landscape:grid phone-landscape:grid-cols-2 phone-landscape:gap-x-3 phone-landscape:divide-y-0"
  >
    {#each ideas.slice(0, visibleCount) as idea (swapRowKey(idea))}
      {@render swapRow(idea)}
    {/each}
  </SuggestionList>
  <div class="min-w-0 space-y-2 pt-2">
    <h3 class="term">Swap in a specific Pokémon</h3>
    <PokemonPicker
      portal={false}
      {options}
      onselect={(pokemon) => (query = pokemon)}
      {disabled}
      label="Swap in a specific Pokémon"
      placeholder="Choose a Pokémon to swap in…"
      disabledPlaceholder=""
    />
    {#if query}
      <div class="flex items-center justify-between gap-2">
        <span class="term min-w-0 truncate">{query}</span>
        <Button variant="quiet" {disabled} onclick={() => (query = '')}>
          Clear
        </Button>
      </div>
      <SuggestionList
        id="swap-search-suggestions"
        label={`Swap suggestions for ${query}`}
        count={searched.length}
        empty={`No usable current ${regulation} set with ${query} for this team.`}
        class="phone-landscape:grid phone-landscape:grid-cols-2 phone-landscape:gap-x-3 phone-landscape:divide-y-0"
      >
        {#each searched as row (swapRowKey(row))}
          {@render swapRow(row)}
        {/each}
      </SuggestionList>
    {/if}
  </div>
</div>
