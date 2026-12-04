<script lang="ts">
  import ChevronsDown from '@lucide/svelte/icons/chevrons-down';
  import ChevronsUp from '@lucide/svelte/icons/chevrons-up';
  import type { Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import HelpButton from '#lib/components/HelpButton.svelte';
  import SourceIcons from '#lib/components/SourceIcons.svelte';
  import StatRows from '#lib/components/StatRows.svelte';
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
    onspreadinput,
    natureRow,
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
    onspreadinput: (next: ChampionsSpread) => void;
    natureRow: Snippet;
  } = $props();

  let draft = $state<ChampionsSpread | null>(null);
  let visibleCatalogCount = $state(10);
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
  const shown = $derived(draft ?? values);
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
    const limit =
      others.filter(({ own: mine }) => mine).length + visibleCatalogCount;
    return {
      any: options.length > 0,
      currentRow: described.find(({ changes }) => !changes.length)?.option,
      rows: others.slice(0, limit),
      hasMore: others.length > limit,
    };
  });

  function pick(option: SpreadSuggestion) {
    if (option.inGame) {
      if (inGameMember) oningame({ kind: 'spread' }, inGameMember);
    } else void onspreadchange(option.spread, option.nature);
    block?.scrollIntoView({
      block: 'nearest',
      behavior: dur(1) ? 'smooth' : 'auto',
    });
  }
</script>

<div
  class="grid min-w-0 gap-4 phone-landscape:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] phone-landscape:items-start phone-landscape:gap-x-3"
>
  <section
    bind:this={block}
    class="plate py-3"
    aria-label="Your spread"
    data-ev-toggle
  >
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
      <span
        class="provenance ms-auto {championsSpreadTotal(shown) === 66
          ? ''
          : 'font-semibold text-warning-content'}"
      >
        {championsSpreadTotal(shown)} / 66
      </span>
    </div>
    <p class="sr-only">
      {formatChampionsSpread(shown) || 'No EVs allocated'}
    </p>
    <div class="mt-2 px-3">
      <StatRows
        pokemon={member.pokemon}
        nature={member.nature ?? ''}
        values={shown}
        ondrag={(next) => (draft = next)}
        oninput={(next) => {
          draft = null;
          if (formatChampionsSpread(next) !== formatChampionsSpread(values))
            onspreadinput(next);
        }}
      />
    </div>
  </section>
  <div class="grid min-w-0 content-start gap-4 phone-landscape:gap-2">
    {@render natureRow()}
    <div class="min-w-0">
      {#if picks.any}
        <div class="flex items-center gap-1 px-0.5">
          <p class="term">Atlas picks</p>
          <HelpButton topic="atlas-picks" label="About Atlas picks" />
        </div>
      {/if}
      {#if picks.rows.length}
        <div
          class="mt-1 grid grid-cols-6 px-3 text-center text-tiny font-bold"
          aria-hidden="true"
        >
          {#each CHAMPIONS_STATS as stat (stat)}
            <span
              class="flex items-center justify-center gap-0.5 {effect?.raised ===
              stat
                ? 'text-error-content'
                : effect?.lowered === stat
                  ? 'text-info-content'
                  : 'text-muted'}"
            >
              {stat}{#if effect?.raised === stat}<ChevronsUp
                  class="size-3"
                />{:else if effect?.lowered === stat}<ChevronsDown
                  class="size-3"
                />{/if}
            </span>
          {/each}
        </div>
      {/if}
      {#key spread}
        <div in:fade={{ duration: dur(200) }}>
          <SuggestionList
            id="set-spread-suggestions"
            label="EV spread suggestions"
            count={picks.rows.length}
            empty={picks.any
              ? 'No other spreads on record.'
              : 'Choose a Nature to see EV spread suggestions.'}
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
</div>
