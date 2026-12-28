<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import MatchupColumns from '#lib/components/MatchupColumns.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import { matchupCells, speedLabel, type MatchupRow } from '#lib/matchups.js';

  let {
    pokemon,
    row,
    speed,
    trickRoom = false,
    note = '',
    onopen,
  }: {
    pokemon: string;
    row: MatchupRow;
    speed?: number;
    trickRoom?: boolean;
    note?: string;
    onopen: () => void;
  } = $props();
</script>

<li class="tap relative min-w-0 rounded-none py-2 text-sm">
  <button
    type="button"
    class="flex min-h-11 w-full items-center gap-2 px-2 text-start font-bold wrap-anywhere after:absolute after:inset-0"
    aria-label="Open {pokemon}"
    onclick={onopen}
  >
    <PokemonSprite {pokemon} />
    <span class="min-w-0 flex-1">{pokemon}</span>
    {#if row.order !== null}
      <span class="provenance shrink-0 font-normal">
        {speedLabel(row, trickRoom)}{speed === undefined ? '' : ` · ${speed}`}
      </span>
    {/if}
    <ChevronRight class="size-4 shrink-0 text-muted" aria-hidden="true" />
  </button>
  {#if resolveBattleForm(row.member).error}
    <p class="provenance">Can't calculate this set.</p>
  {:else}
    <MatchupColumns cells={matchupCells(row)} label="Matchup for {pokemon}" />
    {#if !row.member.spread}
      <p class="provenance">No EVs set</p>
    {/if}
  {/if}
  {#if note}
    <p class="provenance">{note}</p>
  {/if}
</li>
