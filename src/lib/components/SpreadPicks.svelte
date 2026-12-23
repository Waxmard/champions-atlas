<script lang="ts" module>
  let target = $state('');
</script>

<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { untrack, type Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import HelpButton from '#lib/components/HelpButton.svelte';
  import MatchupCard from '#lib/components/MatchupCard.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import PokemonSprite from '#lib/components/PokemonSprite.svelte';
  import SourceIcons from '#lib/components/SourceIcons.svelte';
  import SpreadNumbers from '#lib/components/SpreadNumbers.svelte';
  import StatRows from '#lib/components/StatRows.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { resolveBattleForm } from '#lib/battle-forms.js';
  import { normalize, type Member, type Team } from '#lib/catalog.js';
  import {
    buildsFor,
    catalogState,
    ladderSpreadsFor,
  } from '#lib/catalog-runtime.svelte.js';
  import type { CurrentSetChoice } from '#lib/current-sets.js';
  import {
    benchmarks,
    likelySet,
    matchupRows,
    opposingNames,
    setMatchups,
    threatSets,
  } from '#lib/matchups.js';
  import { dur } from '#lib/motion.js';
  import {
    canonicalNature,
    CHAMPIONS_STATS,
    championsSpreadTotal,
    formatChampionsSpread,
    isCompleteSpread,
    parseChampionsSpread,
    type ChampionsSpread,
  } from '#lib/paste.js';
  import {
    recentFirst,
    recentOpponents,
    rememberOpponent,
  } from '#lib/recent-opponents.js';
  import {
    catalogSpreadSuggestions,
    likelyNature,
    originalSpreadSuggestion,
    spreadChanges,
    standardSpreadSuggestion,
    type SpreadSuggestion,
  } from '#lib/spread-suggestions.js';
  import { later } from '#lib/timers.js';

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
  const format = $derived(catalogState.format);
  const hasNature = $derived(!!canonicalNature(member.nature));
  const basis = $derived(
    hasNature
      ? member
      : {
          ...member,
          nature:
            likelyNature(
              member,
              teams,
              currentRegulation,
              ladderSpreadsFor()
            ) ?? null,
        }
  );
  let threats = $state.raw<Member[]>([]);
  $effect(() => {
    const all = teams;
    const regulation = currentRegulation;
    return later(
      () =>
        (threats = threatSets(
          all,
          regulation,
          (name) => buildsFor(regulation, name)[0]
        )),
      0
    );
  });
  let listOpen = $state(false);
  const shownSet = $derived({
    ...member,
    spread: formatChampionsSpread(shown),
  });
  const mine = $derived(benchmarks(shownSet, threats, format));
  const list = $derived(listOpen ? setMatchups(shownSet, threats, format) : []);
  let recents = $state<string[]>(
    untrack(() => recentOpponents(localStorage, format))
  );
  const names = $derived(
    recentFirst(
      opposingNames(teams, currentRegulation, ladderSpreadsFor()),
      recents
    )
  );
  const likely = $derived(
    target
      ? likelySet(
          target,
          teams,
          currentRegulation,
          buildsFor(currentRegulation, target)[0],
          ladderSpreadsFor()
        )
      : null
  );
  const chosen = $derived(
    likely && {
      pokemon: resolveBattleForm(likely.member).pokemon,
      row: matchupRows([shownSet], likely.member, format)[0],
    }
  );
  function benchmark(pokemon: string) {
    target = pokemon;
    recents = rememberOpponent(localStorage, format, pokemon);
  }
  const scrollToStart = (node: HTMLElement) =>
    node.scrollIntoView({ block: 'start' });
  const lead = (option: SpreadSuggestion) =>
    (option.inferred ? 'Inferred · ' : '') +
    (normalize(option.nature) ===
    normalize(canonicalNature(member.nature) ?? '')
      ? ''
      : option.nature + ' · ');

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
    for (const favorite of favoriteMembers)
      add(originalSpreadSuggestion(member, favorite), 'favorite');
    const own = options.length;
    const suggest = (self: Member) =>
      catalogSpreadSuggestions(
        self,
        teams,
        currentRegulation,
        Infinity,
        teammates,
        ladderSpreadsFor(),
        true
      );
    let found = suggest(member);
    if (!found.length && !hasNature) found = suggest(basis);
    for (const option of found)
      if (!options.some((row) => spreadKey(row) === spreadKey(option)))
        options.push({ spread: option.spread, nature: option.nature });
    if (inGameMember)
      add(originalSpreadSuggestion(member, inGameMember), 'inGame');
    const standard = options.every(
      (option) => !spreadChanges(option.spread, spread).length
    )
      ? standardSpreadSuggestion(basis)
      : undefined;
    if (
      standard &&
      !options.some((row) => spreadKey(row) === spreadKey(standard))
    )
      options.push(standard);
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

{#snippet search()}
  <div class="grid min-w-0 gap-2">
    <PokemonPicker
      options={names}
      onselect={benchmark}
      label="Benchmark against a Pokémon"
      placeholder="Find a Pokémon to benchmark…"
      portal={false}
    />
    {#if chosen}
      <ul aria-label="Chosen benchmark" class="min-w-0">
        {#key target}
          <MatchupCard
            pokemon={chosen.pokemon}
            row={chosen.row}
            speed={chosen.row.opposing}
            onremove={() => (target = '')}
          />
        {/key}
      </ul>
    {/if}
  </div>
{/snippet}

{#if listOpen}
  <section
    aria-label="Matchups"
    class="enter-fade grid gap-3"
    use:scrollToStart
  >
    <div>
      <Button
        variant="quiet"
        onpointerdown={(event) => event.preventDefault()}
        onclick={() => (listOpen = false)}
      >
        Back
      </Button>
    </div>
    {@render search()}
    <p class="provenance max-w-[68ch]">
      {member.pokemon}{list[0]?.row.speed === undefined
        ? ''
        : ` (${list[0].row.speed} Speed)`} against the most used Pokémon, each on
      its most common set.
    </p>
    {#if list.length}
      <ul aria-label="Matchups" class="min-w-0 space-y-2">
        {#each list as { pokemon, row } (pokemon)}
          <MatchupCard {pokemon} {row} speed={row.opposing} />
        {/each}
      </ul>
    {:else}
      <p class="provenance">Can't calculate this set.</p>
    {/if}
  </section>
{:else}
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
      {#if mine.length}
        <div class="mt-3 flex items-center gap-1 px-3">
          <p class="term">Benchmarks</p>
          <HelpButton topic="benchmarks" label="About benchmarks" />
        </div>
        <div class="mt-1 grid min-w-0 gap-2 px-3">
          <button
            type="button"
            class="field w-full items-center gap-2 py-2 text-start"
            aria-label="Open matchups"
            onclick={() => (listOpen = true)}
          >
            <span
              class="grid min-w-0 flex-1 grid-cols-[repeat(3,auto)] gap-x-1 gap-y-1.5"
            >
              {#each mine as cell (cell.label)}
                <span
                  class="provenance flex min-w-0 items-center gap-0.5 whitespace-nowrap"
                >
                  {cell.label}
                  {#if cell.pokemon}
                    <PokemonSprite pokemon={cell.pokemon} size={16} />
                  {:else}
                    —
                  {/if}
                </span>
              {/each}
            </span>
            <ChevronRight
              class="size-4 shrink-0 text-muted"
              aria-hidden="true"
            />
          </button>
          {@render search()}
        </div>
      {/if}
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
              <span class="text-muted">{stat}</span>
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
                : 'No EV spread suggestions for this Pokémon.'}
              hasMore={picks.hasMore}
              onshowmore={() => (visibleCatalogCount += 5)}
            >
              {#each picks.rows as { option, changes } (spreadKey(option))}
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
                          : option.inferred
                            ? ' (inferred)'
                            : '') +
                    ', ' +
                    changes.join(', ').toLowerCase()}
                  onclick={() => pick(option)}
                >
                  <span class="min-w-0 flex-1 py-1.5">
                    <SpreadNumbers
                      spread={option.spread}
                      nature={option.nature}
                      {baseline}
                    />
                    <span class="provenance mt-0.5 flex items-center gap-1">
                      <SourceIcons
                        original={!!option.original}
                        inGame={!!option.inGame}
                        favorite={!!option.favorite}
                      />
                      <span class="min-w-0">
                        {lead(option)}{changes.join(' · ')}
                      </span>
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
{/if}
