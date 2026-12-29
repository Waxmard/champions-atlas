<script lang="ts">
  import { tick } from 'svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SetPreview from '#lib/components/SetPreview.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import TeamToolModal from '#lib/components/TeamToolModal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { regulationLabel, type Member, type Team } from '#lib/catalog.js';
  import { ladderFor, ladderSpreadsFor } from '#lib/catalog-runtime.svelte.js';
  import {
    memberRosterError,
    repeatedItemError,
  } from '#lib/member-validation.js';
  import { memberSetSignature } from '#lib/spread-provenance.js';
  import {
    onePerPokemon,
    pokemonSuggestions,
    SLOT_SUGGESTION_LIMIT,
    swapSuggestions,
    type SwapSuggestion,
  } from '#lib/swap-suggestions.js';
  import { swapIdeas, swapTargets } from '#lib/swap-ideas.js';
  import { canonicalSnapshot } from '#lib/team-history.js';
  import { favoriteMembersFor, type SavedTeam } from '#lib/workbench.js';

  interface Props {
    members: Member[];
    teams: Team[];
    currentRegulation: string;
    favoriteTeams?: SavedTeam[];
    disabled?: boolean;
    error?: string;
    onapply: (slot: number, member: Member) => void;
    onclose: () => void;
  }

  let {
    members,
    teams,
    currentRegulation,
    favoriteTeams = [],
    disabled = false,
    error = '',
    onapply,
    onclose,
  }: Props = $props();
  let focus = $state<number | null>(null);
  let query = $state('');
  let extra = $state(0);
  let preview = $state.raw<{
    title: string;
    slot: number;
    member: Member;
  } | null>(null);
  let list = $state<HTMLDivElement>();
  let listScroll = 0;
  let opener: HTMLElement | null = null;
  const regulation = $derived(regulationLabel(currentRegulation));
  const ladderRegulation = $derived(
    regulationLabel(ladderSpreadsFor().regulation)
  );
  const mates = $derived(members.filter((_, index) => index !== focus));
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
  const slotIdeas = $derived.by<SwapSuggestion[]>(() => {
    if (focus === null) return [];
    const index = focus;
    return onePerPokemon(
      pokemonSuggestions(
        mates,
        teams,
        currentRegulation,
        members[index].pokemon,
        '',
        { limit: SLOT_SUGGESTION_LIMIT, ladder: ladderFor(currentRegulation) },
        favoriteTeams
      )
    ).map((idea) => ({ ...idea, slot: index }));
  });
  const suggested = $derived(focus === null ? ideas : slotIdeas);
  const visibleCount = $derived((focus === null ? 4 : 10) + extra);
  const setKey = (member: Member) =>
    memberSetSignature(member) ?? canonicalSnapshot(member);
  const favoriteSets = $derived.by(() => {
    const rows: {
      member: Member;
      teamName: string;
      reason: string;
      key: string;
    }[] = [];
    if (focus === null) return rows;
    const currentKey = setKey(members[focus]);
    for (const entry of favoriteMembersFor(
      members[focus],
      favoriteTeams,
      mates
    )) {
      const key = setKey(entry.member);
      if (key === currentKey || rows.some((row) => row.key === key)) continue;
      rows.push({
        ...entry,
        reason:
          memberRosterError(entry.member, mates) ||
          repeatedItemError(entry.member, mates),
        key,
      });
    }
    return rows;
  });
  const searched = $derived(
    query
      ? swapSuggestions(
          members,
          teams,
          currentRegulation,
          query,
          favoriteTeams
        ).filter((row) => focus === null || row.slot === focus)
      : []
  );
  const options = $derived(
    swapTargets(members, teams, currentRegulation, favoriteTeams)
  );
  const swapRowKey = (row: SwapSuggestion) =>
    `${row.slot}:${row.favorite ? 'fav:' + (row.favoriteTeamName ?? '') : 'cat'}:${row.pokemon}:${row.member.item ?? ''}:${row.member.ability ?? ''}:${row.member.nature ?? ''}:${row.member.spread ?? ''}:${row.member.moves.join(',')}`;
  const joined = (parts: (string | null | undefined)[]) =>
    parts.filter(Boolean).join(' · ');
  const favoriteLabel = (row: SwapSuggestion) =>
    row.favorite
      ? row.favoriteTeamName
        ? `Favorite (${row.favoriteTeamName})`
        : 'Favorite'
      : '';
  const headline = (index: number, note: string) =>
    joined([
      `Replaces ${members[index]?.pokemon ?? `slot ${index + 1}`}`,
      note,
    ]);

  function show(index: number | null) {
    focus = index;
    extra = 0;
    if (list?.parentElement) list.parentElement.scrollTop = 0;
  }
  function openPreview(
    from: HTMLElement | null,
    index: number,
    member: Member,
    note: string
  ) {
    opener = from;
    listScroll = list?.parentElement?.scrollTop ?? 0;
    preview = { title: headline(index, note), slot: index, member };
  }
  async function closePreview() {
    const scroller = list?.parentElement;
    preview = null;
    await tick();
    if (scroller) scroller.scrollTop = listScroll;
    opener?.focus({ preventScroll: true });
  }
  function pick(pokemon: string) {
    query = pokemon;
    if (focus === null || searched.length !== 1) return;
    const [row] = searched;
    openPreview(null, row.slot, row.member, favoriteLabel(row));
  }
  const onback = $derived(
    preview ? closePreview : focus !== null ? () => show(null) : undefined
  );
</script>

{#snippet swapRow(row: SwapSuggestion)}
  {const details = $derived(
    joined([row.member.item, row.member.ability, row.member.nature])
  )}
  <SuggestionRow
    label={focus === null
      ? `Preview ${row.member.pokemon} set for slot ${row.slot + 1}`
      : `Preview ${row.member.pokemon} set`}
    glyph={{ kind: 'pokemon', value: row.member.pokemon }}
    primary={row.member.pokemon}
    secondary={focus === null
      ? headline(row.slot, favoriteLabel(row))
      : joined([favoriteLabel(row), details])}
    tertiary={focus === null
      ? details || 'No item, ability, or nature listed'
      : ''}
    {disabled}
    onclick={(event) =>
      openPreview(
        event.currentTarget as HTMLElement,
        row.slot,
        row.member,
        favoriteLabel(row)
      )}
  />
{/snippet}

{#snippet applyActions(close: () => void)}
  <Button variant="quiet" class="me-auto" onclick={close}>Cancel</Button>
  <Button
    variant="primary"
    {disabled}
    onclick={() => preview && onapply(preview.slot, preview.member)}
  >
    Apply swap
  </Button>
{/snippet}

<TeamToolModal
  title="Swaps"
  {members}
  {focus}
  onfocus={show}
  {error}
  actions={preview ? applyActions : undefined}
  {onback}
  {onclose}
>
  {#if preview}
    <SetPreview title={preview.title} member={preview.member} />
  {/if}

  <div bind:this={list} hidden={!!preview} class="enter-fade min-w-0 space-y-3">
    {#if disabled}
      <p class="provenance">Finish editing or fix team text to apply a swap.</p>
    {/if}
    <PokemonPicker
      portal={false}
      {options}
      onselect={pick}
      {disabled}
      label="Swap in a specific Pokémon"
      placeholder="Search any Pokémon…"
      disabledPlaceholder=""
    />
    {#if query}
      <div class="flex items-center justify-between gap-2">
        <span class="term min-w-0 truncate">{query}</span>
        <Button
          variant="quiet"
          class="min-h-11"
          {disabled}
          onclick={() => (query = '')}
        >
          Clear
        </Button>
      </div>
      <SuggestionList
        id="swap-search-suggestions"
        label={`Swap suggestions for ${query}`}
        count={searched.length}
        empty={`No usable current ${regulation} set with ${query} for this team.`}
        class="phone-landscape:grid-cols-2 phone-landscape:gap-x-3"
      >
        {#each searched as row (swapRowKey(row))}
          {@render swapRow(row)}
        {/each}
      </SuggestionList>
    {:else}
      {#if focus === null && ideas.length}
        <p class="provenance max-w-[68ch]">
          Suggestions are built from catalog teams{ladderFor(currentRegulation)
            ? ` and ${ladderRegulation} ladder pairings`
            : ''}. Tap one to preview the whole set before applying it.
        </p>
      {/if}
      {#if favoriteSets.length}
        <p class="term">Favorite sets</p>
        <SuggestionList
          id="swap-favorite-sets"
          label="Favorite sets for this Pokémon"
          count={favoriteSets.length}
          class="phone-landscape:grid-cols-2 phone-landscape:gap-x-3"
        >
          {#each favoriteSets as fav (fav.key)}
            <SuggestionRow
              label={`Preview favorite ${fav.member.pokemon} set from ${fav.teamName}`}
              glyph={{ kind: 'pokemon', value: fav.member.pokemon }}
              primary={fav.member.pokemon}
              secondary={joined([
                fav.teamName,
                fav.member.item,
                fav.member.ability,
                fav.member.nature,
              ])}
              effect={fav.reason}
              disabled={disabled || !!fav.reason}
              onclick={(event) =>
                focus !== null &&
                openPreview(
                  event.currentTarget as HTMLElement,
                  focus,
                  fav.member,
                  `Favorite (${fav.teamName})`
                )}
            />
          {/each}
        </SuggestionList>
      {/if}
      <SuggestionList
        id="swap-suggestions"
        label="Suggested swaps"
        count={suggested.length}
        empty={focus === null
          ? 'No catalog team or ladder pairing fits this team yet. Search for a Pokémon above.'
          : `No suggested swaps for ${members[focus].pokemon} yet. Search for a Pokémon above.`}
        hasMore={suggested.length > visibleCount}
        onshowmore={() => (extra += 5)}
        class="phone-landscape:grid-cols-2 phone-landscape:gap-x-3"
      >
        {#each suggested.slice(0, visibleCount) as row (swapRowKey(row))}
          {@render swapRow(row)}
        {/each}
      </SuggestionList>
    {/if}
  </div>
</TeamToolModal>
