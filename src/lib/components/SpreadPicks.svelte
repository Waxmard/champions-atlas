<script lang="ts">
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import { fade, scale } from 'svelte/transition';
  import HelpButton from '#lib/components/HelpButton.svelte';
  import SourceIcons from '#lib/components/SourceIcons.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { normalize, type Member, type Team } from '#lib/catalog.js';
  import { ladderSpreadsFor } from '#lib/catalog-runtime.svelte.js';
  import type { CurrentSetChoice } from '#lib/current-sets.js';
  import { dur } from '#lib/motion.js';
  import {
    CHAMPIONS_STATS,
    championsSpreadTotal,
    formatChampionsSpread,
    isCompleteSpread,
    natureEffect,
    parseChampionsSpread,
    type ChampionsSpread,
  } from '#lib/paste.js';
  import {
    catalogSpreadSuggestions,
    originalSpreadSuggestion,
    spreadChanges,
    spreadFilterMatches,
    spreadFilters,
    standardSpreadSuggestion,
    type SpreadSuggestion,
  } from '#lib/spread-suggestions.js';

  let {
    member,
    currentRegulation,
    teams,
    teammates,
    originalMember,
    inGameMember,
    favoriteMembers = [],
    onspreadchange,
    oningame,
    onmanual,
  }: {
    member: Member;
    currentRegulation: string;
    teams: Team[];
    teammates: Member[];
    originalMember?: Member;
    inGameMember?: Member;
    favoriteMembers?: Member[];
    onspreadchange: (
      spread: string,
      nature?: string | null
    ) => Promise<boolean>;
    oningame: (choice: CurrentSetChoice, displayed: Member) => void;
    onmanual: () => void;
  } = $props();

  let visibleCatalogCount = $state(10);
  let filter = $state('');
  let block = $state<HTMLElement>();
  const spread = $derived(member.spread || '');
  const effect = $derived(natureEffect(member.nature));
  const current = $derived(parseChampionsSpread(spread));
  const baseline = $derived(isCompleteSpread(current) ? current : null);
  const values = $derived(
    current ??
      ({
        HP: 0,
        Atk: 0,
        Def: 0,
        SpA: 0,
        SpD: 0,
        Spe: 0,
      } satisfies ChampionsSpread)
  );
  const spreadKey = (option: { nature: string; spread: string }) =>
    `${normalize(option.nature)}|${normalize(option.spread)}`;

  const picks = $derived.by(() => {
    const options: SpreadSuggestion[] = [];
    const add = (
      found: SpreadSuggestion | undefined,
      flag: 'original' | 'inGame' | 'favorite'
    ) => {
      if (!found) return;
      const existing = options.find(
        (row) => spreadKey(row) === spreadKey(found)
      );
      if (existing) existing[flag] = true;
      else
        options.push({
          spread: found.spread,
          nature: found.nature,
          [flag]: true,
        });
    };
    if (originalMember)
      add(originalSpreadSuggestion(member, originalMember), 'original');
    if (inGameMember)
      add(originalSpreadSuggestion(member, inGameMember), 'inGame');
    for (const favorite of favoriteMembers)
      add(originalSpreadSuggestion(member, favorite), 'favorite');
    const own = options.length;
    for (const option of catalogSpreadSuggestions(
      member,
      teams,
      currentRegulation,
      Infinity,
      teammates,
      ladderSpreadsFor()
    ))
      if (!options.some((row) => spreadKey(row) === spreadKey(option)))
        options.push({ spread: option.spread, nature: option.nature });
    const standard = options.length
      ? undefined
      : standardSpreadSuggestion(member);
    if (standard) options.push(standard);
    const described = options.map((option, index) => ({
      option,
      own: index < own,
      changes: spreadChanges(option.spread, spread),
    }));
    const others = described.filter(({ changes }) => changes.length);
    const chips = spreadFilters(others.map(({ changes }) => changes));
    const active = chips.includes(filter) ? filter : '';
    const matching = active
      ? others.filter(({ changes }) => spreadFilterMatches(active, changes))
      : others;
    const limit =
      matching.filter(({ own: mine }) => mine).length + visibleCatalogCount;
    return {
      any: options.length > 0,
      currentRow: described.find(({ changes }) => !changes.length)?.option,
      chips,
      active,
      rows: matching.slice(0, limit),
      hasMore: matching.length > limit,
    };
  });

  function pick(option: SpreadSuggestion) {
    filter = '';
    if (option.inGame) {
      if (inGameMember) oningame({ kind: 'spread' }, inGameMember);
    } else void onspreadchange(option.spread, option.nature);
    block?.scrollIntoView({
      block: 'nearest',
      behavior: dur(1) ? 'smooth' : 'auto',
    });
  }
</script>

{#snippet header()}
  <div
    class="mt-1 grid grid-cols-6 px-3 text-center text-tiny font-bold"
    aria-hidden="true"
  >
    {#each CHAMPIONS_STATS as stat (stat)}
      <span
        class={effect?.raised === stat
          ? 'text-error-content'
          : effect?.lowered === stat
            ? 'text-info-content'
            : 'text-muted'}
      >
        {stat}{effect?.raised === stat
          ? ' ↑'
          : effect?.lowered === stat
            ? ' ↓'
            : ''}
      </span>
    {/each}
  </div>
{/snippet}

<div class="grid min-w-0 gap-4">
  <section bind:this={block} class="plate py-3" aria-label="Your spread">
    <div class="flex items-center gap-1 px-3">
      <p class="term">Your spread</p>
      <span class="flex items-center gap-1 text-muted">
        <SourceIcons
          original={!!picks.currentRow?.original}
          inGame={!!picks.currentRow?.inGame}
          favorite={!!picks.currentRow?.favorite}
        />
      </span>
      <HelpButton topic="evs" label="About EVs" />
      <span class="provenance ms-auto">
        {championsSpreadTotal(values)} / 66
      </span>
    </div>
    <p class="sr-only">
      {formatChampionsSpread(values) || 'No EVs allocated'}
    </p>
    {@render header()}
    <div
      class="grid grid-cols-6 px-3 text-center text-lg font-bold tabular-nums"
      aria-hidden="true"
    >
      {#each CHAMPIONS_STATS as stat (stat)}
        {#key values[stat]}
          <span
            class={values[stat] ? '' : 'font-normal text-muted'}
            in:scale={{ start: 1.4, delay: dur(150), duration: dur(300) }}
          >
            {values[stat]}
          </span>
        {/key}
      {/each}
    </div>
    <div class="mt-3 px-3">
      <button
        type="button"
        class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-field border border-base-300 bg-base-200 px-3 text-sm font-semibold"
        aria-haspopup="dialog"
        data-ev-toggle
        onclick={onmanual}
      >
        <SlidersHorizontal class="size-4" aria-hidden="true" />
        Adjust EVs manually
      </button>
    </div>
  </section>
  <div class="min-w-0">
    {#if picks.any}
      <p class="term flex items-center gap-1 px-0.5">
        Atlas picks
        <HelpButton topic="atlas-picks" label="About Atlas picks" />
      </p>
    {/if}
    {#if picks.chips.length}
      <div
        role="group"
        aria-label="Filter spreads by change"
        class="mt-1 flex flex-wrap gap-2"
      >
        {#each picks.chips as chip (chip)}
          <button
            type="button"
            class="min-h-11 rounded-full border px-3 text-sm font-semibold {picks.active ===
            chip
              ? 'border-primary bg-primary/10'
              : 'border-base-300 bg-base-200'}"
            aria-pressed={picks.active === chip}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => (filter = picks.active === chip ? '' : chip)}
          >
            {chip}
          </button>
        {/each}
      </div>
    {/if}
    {#if picks.rows.length}
      {@render header()}
    {/if}
    {#key spread + '|' + picks.active}
      <div in:fade={{ duration: dur(200) }}>
        <SuggestionList
          id="set-spread-suggestions"
          label="EV spread suggestions"
          count={picks.rows.length}
          empty={picks.any
            ? 'No other spreads on record.'
            : 'Choose a Nature to see EV spread suggestions, or adjust EVs manually.'}
          hasMore={picks.hasMore}
          onshowmore={() => (visibleCatalogCount += 5)}
        >
          {#each picks.rows as { option, changes } (spreadKey(option))}
            {@const evs = parseChampionsSpread(option.spread)}
            <SuggestionRow
              label={'Use ' +
                option.nature +
                ' spread ' +
                option.spread +
                (option.inGame
                  ? option.original
                    ? ' (original team and in-game set)'
                    : ' (in-game set)'
                  : option.original
                    ? ' (original team)'
                    : option.favorite
                      ? ' (favorite team)'
                      : '') +
                ', ' +
                changes.join(', ').toLowerCase()}
              onclick={() => pick(option)}
            >
              <span class="min-w-0 flex-1 py-1.5">
                <span
                  class="grid grid-cols-6 text-center font-semibold tabular-nums"
                >
                  {#each CHAMPIONS_STATS as stat (stat)}
                    {@const value = evs?.[stat] ?? 0}
                    <span
                      class={(baseline ? value !== baseline[stat] : value)
                        ? ''
                        : 'font-normal text-muted'}
                    >
                      {value}
                    </span>
                  {/each}
                </span>
                {#if baseline}
                  <span
                    class="grid min-h-4 grid-cols-6 text-center text-tiny font-semibold tabular-nums"
                    aria-hidden="true"
                  >
                    {#each CHAMPIONS_STATS as stat (stat)}
                      {@const change = (evs?.[stat] ?? 0) - baseline[stat]}
                      <span
                        class={change > 0
                          ? 'text-success-content'
                          : 'text-error-content'}
                      >
                        {change > 0
                          ? `+${change}`
                          : change < 0
                            ? `−${-change}`
                            : ''}
                      </span>
                    {/each}
                  </span>
                {/if}
                <span class="provenance mt-0.5 flex items-center gap-1">
                  <SourceIcons
                    original={!!option.original}
                    inGame={!!option.inGame}
                    favorite={!!option.favorite}
                  />
                  <span class="min-w-0">{changes.join(' · ')}</span>
                </span>
              </span>
            </SuggestionRow>
          {/each}
        </SuggestionList>
      </div>
    {/key}
  </div>
</div>
