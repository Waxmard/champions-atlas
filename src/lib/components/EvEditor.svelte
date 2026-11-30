<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import X from '@lucide/svelte/icons/x';
  import HelpButton from '#lib/components/HelpButton.svelte';
  import {
    balanceChampionsStat,
    CHAMPIONS_STATS,
    championsSpreadTotal,
    formatChampionsSpread,
    NATURES,
    natureEffect,
    parseChampionsSpread,
    type ChampionsSpread,
    type ChampionsStat,
  } from '#lib/paste.js';
  import { normalize, type Member, type Team } from '#lib/catalog.js';
  import { afterFrame } from '#lib/timers.js';
  import Modal from '#lib/components/Modal.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    catalogSpreadSuggestions,
    originalSpreadSuggestion,
    spreadChanges,
    standardSpreadSuggestion,
    type SpreadSuggestion,
  } from '#lib/spread-suggestions.js';
  import { ladderSpreadsFor } from '#lib/catalog-runtime.svelte.js';
  import type { CatalogSuggestion } from '#lib/workbench.js';
  import type { CurrentSetChoice } from '#lib/current-sets.js';

  let {
    member,
    currentRegulation,
    teams,
    teammates,
    natureSuggestions,
    originalMember,
    inGameMember,
    favoriteMembers = [],
    error = '',
    onspreadchange,
    onnaturechange,
    oningame,
  }: {
    member: Member;
    currentRegulation: string;
    teams: Team[];
    teammates: Member[];
    natureSuggestions: CatalogSuggestion[];
    originalMember?: Member;
    inGameMember?: Member;
    favoriteMembers?: Member[];
    error?: string;
    onspreadchange: (
      spread: string,
      nature?: string | null
    ) => Promise<boolean>;
    onnaturechange: (nature: string) => void;
    oningame: (choice: CurrentSetChoice, displayed: Member) => void;
  } = $props();
  let visibleCatalogCount = $state(10);
  let visibleNatureCount = $state(3);
  let natureDraft = $state<string | null>(null);
  let natureQuery = $state('');
  let manualOpen = $state(false);
  const natureValue = $derived(natureDraft ?? member.nature ?? '');
  const natureMatches = $derived(
    natureSuggestions.filter((option) =>
      normalize(option.value).includes(normalize(natureQuery))
    )
  );
  const extraFavoriteNatures = $derived(
    natureMatches.filter((opt) => opt.favorite && !opt.original && !opt.inGame)
      .length
  );
  const visibleNatures = $derived(
    natureMatches.slice(0, visibleNatureCount + extraFavoriteNatures)
  );
  const hasMoreNatures = $derived(
    natureMatches.length > visibleNatureCount + extraFavoriteNatures
  );
  function commitNature(blurOnSuccess = false): boolean {
    if (natureDraft === null) {
      if (blurOnSuccess) (document.activeElement as HTMLElement | null)?.blur();
      return true;
    }
    const raw = natureDraft.trim();
    const matched = !raw
      ? ''
      : normalize(raw) === normalize(member.nature ?? '')
        ? (member.nature ?? '')
        : (natureSuggestions.find(
            (opt) => normalize(opt.value) === normalize(raw)
          )?.value ?? NATURES.find((n) => normalize(n) === normalize(raw)));
    if (matched !== undefined) {
      natureDraft = null;
      natureQuery = '';
      visibleNatureCount = 3;
      onnaturechange(matched);
      if (blurOnSuccess) (document.activeElement as HTMLElement | null)?.blur();
      return true;
    }
    onnaturechange(raw);
    const input = document.getElementById(
      'set-nature-input'
    ) as HTMLElement | null;
    queueMicrotask(() => input?.focus({ preventScroll: true }));
    afterFrame(() => input?.focus({ preventScroll: true }));
    return false;
  }
  const spreadKey = (candidateNature: string, candidateSpread: string) =>
    `${normalize(candidateNature)}|${normalize(candidateSpread)}`;

  const spreadSuggestions = $derived.by(() => {
    const rows: SpreadSuggestion[] = [];
    const original =
      originalMember && originalSpreadSuggestion(member, originalMember);
    if (original) rows.push(original);
    const inGame =
      inGameMember && originalSpreadSuggestion(member, inGameMember);
    if (inGame) {
      const key = spreadKey(inGame.nature, inGame.spread);
      const existing = rows.find(
        (row) => spreadKey(row.nature, row.spread) === key
      );
      if (existing) {
        existing.inGame = true;
        existing.source = 'Original team · My in-game set';
      } else {
        rows.push({
          ...inGame,
          source: 'My in-game set',
          original: undefined,
          inGame: true,
        });
      }
    }
    for (const favMember of favoriteMembers) {
      const fav = originalSpreadSuggestion(member, favMember);
      if (!fav) continue;
      const key = spreadKey(fav.nature, fav.spread);
      const existing = rows.find(
        (row) => spreadKey(row.nature, row.spread) === key
      );
      if (existing) {
        if (!existing.favorite) {
          existing.favorite = true;
          existing.source += ' · Favorite team';
        }
      } else {
        rows.push({
          ...fav,
          source: 'Favorite team',
          original: undefined,
          favorite: true,
        });
      }
    }
    let catalogCount = 0;
    let hasMore = false;
    for (const option of catalogSpreadSuggestions(
      member,
      teams,
      currentRegulation,
      visibleCatalogCount + rows.length + 1,
      teammates,
      ladderSpreadsFor()
    )) {
      const key = spreadKey(option.nature, option.spread);
      if (rows.some((row) => spreadKey(row.nature, row.spread) === key))
        continue;
      if (catalogCount === visibleCatalogCount) {
        hasMore = true;
        continue;
      }
      rows.push({
        spread: option.spread,
        nature: option.nature,
        source: '',
      });
      catalogCount++;
    }
    const standard = rows.length ? undefined : standardSpreadSuggestion(member);
    if (standard) rows.push(standard);
    return { rows, hasMore };
  });
  const spread = $derived(member.spread || '');
  const nature = $derived(member.nature || '');

  let draft = $state<ChampionsSpread | null>(null);
  const values = $derived(
    draft ||
      parseChampionsSpread(spread) ||
      ({
        HP: 0,
        Atk: 0,
        Def: 0,
        SpA: 0,
        SpD: 0,
        Spe: 0,
      } satisfies ChampionsSpread)
  );
  const total = $derived(championsSpreadTotal(values));
  const allocation = $derived(
    `${formatChampionsSpread(values) || 'No EVs allocated'} · ${total} / 66`
  );
  const effect = $derived(natureEffect(nature));

  const clampEv = (value: number) => Math.max(0, Math.min(32, value || 0));
  let rejected = $state(false);
  function setStat(stat: (typeof CHAMPIONS_STATS)[number], value: number) {
    draft = { ...values, [stat]: clampEv(value) };
    rejected = false;
  }
  let openedSpread = '';
  function openManual() {
    openedSpread = spread;
    manualOpen = true;
  }
  async function cancelManual() {
    draft = null;
    rejected = false;
    await onspreadchange(openedSpread);
    manualOpen = false;
  }
  async function finishManual() {
    if (draft && !(await onspreadchange(formatChampionsSpread(draft)))) {
      rejected = true;
      return;
    }
    draft = null;
    manualOpen = false;
  }
  export function flush(): void {
    if (natureDraft !== null) commitNature(false);
  }
  function setFromPointer(
    event: PointerEvent,
    input: HTMLInputElement,
    stat: ChampionsStat
  ) {
    const rect = input.getBoundingClientRect();
    const style = getComputedStyle(input);
    const configuredThumb = Number.parseFloat(
      style.getPropertyValue('--range-thumb-size')
    );
    const thumbSize = Number.isFinite(configuredThumb) ? configuredThumb : 16;
    const travel = rect.width - thumbSize;
    if (travel <= 0) return;
    const fraction = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left - thumbSize / 2) / travel)
    );
    setStat(
      stat,
      Math.round(32 * (style.direction === 'rtl' ? 1 - fraction : fraction))
    );
  }
  function startPointer(event: PointerEvent, stat: ChampionsStat) {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const input = event.currentTarget as HTMLInputElement;
    input.focus();
    input.setPointerCapture(event.pointerId);
    setFromPointer(event, input, stat);
  }
  function movePointer(event: PointerEvent, stat: ChampionsStat) {
    const input = event.currentTarget as HTMLInputElement;
    if (input.hasPointerCapture(event.pointerId))
      setFromPointer(event, input, stat);
  }
  function finishPointer(event: PointerEvent) {
    const input = event.currentTarget as HTMLInputElement;
    if (input.hasPointerCapture(event.pointerId))
      input.releasePointerCapture(event.pointerId);
  }
</script>

<section
  class="plate enter-fade min-w-0 p-3.5 sm:p-4 phone-landscape:contents"
  aria-label="EV editor"
>
  <fieldset
    class="mb-4 grid min-w-0 gap-2 border-b pb-4 phone-landscape:row-span-3 phone-landscape:mb-0 phone-landscape:border-b-0 phone-landscape:pb-0"
  >
    <legend class="sr-only">Nature</legend>
    <div class="flex items-center gap-1">
      <label for="set-nature-input" class="term">Nature</label>
      <HelpButton topic="nature" label="About natures" />
    </div>
    <div class="field">
      <input
        id="set-nature-input"
        class="grow bg-transparent text-sm focus:outline-none"
        value={natureValue}
        onfocus={() => {
          if (natureDraft === null) natureQuery = '';
          visibleNatureCount = 3;
        }}
        onclick={() => {
          if (natureDraft === null) natureQuery = '';
          visibleNatureCount = 3;
        }}
        oninput={(event) => {
          natureQuery = event.currentTarget.value;
          natureDraft = event.currentTarget.value;
          visibleNatureCount = 3;
        }}
        onblur={() => commitNature(false)}
        onkeydown={(event) => {
          if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            commitNature(true);
          }
        }}
      />
      {#if natureValue}
        <Button
          variant="quiet"
          size="icon-compact"
          class="-me-2"
          aria-label="Clear nature"
          onpointerdown={(event) => event.preventDefault()}
          onclick={() => {
            natureDraft = null;
            natureQuery = '';
            onnaturechange('');
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          <X class="size-4" />
        </Button>
      {/if}
    </div>
    <SuggestionList
      id="set-nature-suggestions"
      label="Nature suggestions"
      count={visibleNatures.length}
      empty="No catalog nature suggestions for this Pokémon."
      hasMore={hasMoreNatures}
      class="grid grid-cols-3 items-start gap-1.5 divide-y-0"
      moreLabel="Show 6 more"
      onshowmore={() => (visibleNatureCount += 6)}
    >
      {#each visibleNatures as option (option.value)}
        {@const modifier = natureEffect(option.value)}
        {@const active = normalize(option.value) === normalize(nature)}
        {@const source = [
          option.original ? 'Original' : '',
          option.inGame ? 'In-game' : '',
          option.favorite ? 'Favorite' : '',
        ]
          .filter(Boolean)
          .join(' · ')}
        <li class="grid min-w-0 gap-0.5">
          <button
            type="button"
            class="grid min-h-11 w-full content-center rounded-field border px-2 py-1.5 text-start {active
              ? 'border-primary bg-primary/10'
              : 'border-base-300 bg-base-200'}"
            aria-pressed={active}
            aria-label={`Use ${option.value} nature${
              option.original
                ? option.inGame
                  ? ' (original and in-game)'
                  : ' (original)'
                : option.inGame
                  ? ' (in-game)'
                  : option.favorite
                    ? ' (favorite)'
                    : ''
            }`}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => {
              if (normalize(option.value) !== normalize(member.nature ?? '')) {
                visibleCatalogCount = 10;
                visibleNatureCount = 3;
              }
              natureDraft = null;
              natureQuery = '';
              if (option.inGame) {
                if (inGameMember) oningame({ kind: 'nature' }, inGameMember);
              } else onnaturechange(option.value);
              (document.activeElement as HTMLElement | null)?.blur();
            }}
          >
            <span class="truncate text-sm font-semibold">{option.value}</span>
            <span class="provenance truncate">
              {modifier
                ? `+${modifier.raised} −${modifier.lowered}`
                : 'Neutral'}
            </span>
          </button>
          {#if source}
            <p class="provenance text-center">{source}</p>
          {/if}
        </li>
      {/each}
    </SuggestionList>
  </fieldset>
  <p
    class="provenance mb-2 flex items-center gap-1 px-0.5 phone-landscape:mb-0"
  >
    {allocation}
    <HelpButton topic="evs" label="About EVs" />
  </p>
  <Button
    variant="quiet"
    class="-ms-3 phone-landscape:justify-self-start"
    aria-haspopup="dialog"
    data-ev-toggle
    onclick={openManual}
  >
    Adjust EVs manually
  </Button>
  {#if manualOpen}
    <Modal title="Adjust EVs manually" onclose={finishManual}>
      {#snippet actions(close)}
        {#if rejected && error}
          <p role="alert" class="w-full text-sm text-error-content">{error}</p>
        {/if}
        <Button variant="quiet" class="me-auto" onclick={cancelManual}>
          Cancel
        </Button>
        <p class="provenance hidden self-center phone-landscape:block">
          {total} / 66
        </p>
        <Button variant="primary" onclick={close}>Done</Button>
      {/snippet}
      <p class="provenance mb-2 phone-landscape:hidden">{total} / 66</p>
      <div
        class="grid divide-y phone-landscape:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] phone-landscape:gap-x-3 phone-landscape:divide-y-0"
      >
        {#each CHAMPIONS_STATS as stat (stat)}
          {@const currentVal = values[stat]}
          {@const target = balanceChampionsStat(values, stat)[stat]}
          {@const delta = target - currentVal}
          <div
            class="space-y-1 py-2 first:pt-0 last:pb-0 phone-landscape:py-1 phone-landscape:first:pt-1 phone-landscape:last:pb-1"
          >
            <div class="flex items-center gap-2">
              <span
                class="term inline-flex w-12 justify-center phone-landscape:w-auto"
              >
                {stat}
              </span>
              {#if effect && effect.raised === stat}
                <span
                  class="value font-semibold"
                  aria-hidden="true"
                  title={`${nature} raises ${stat} by 10%`}
                >
                  +10%
                </span>
              {:else if effect && effect.lowered === stat}
                <span
                  class="value text-base-content/70"
                  aria-hidden="true"
                  title={`${nature} lowers ${stat} by 10%`}
                >
                  -10%
                </span>
              {/if}
              <div class="ms-auto flex items-center gap-1">
                <Button
                  variant="quiet"
                  class="h-auto min-h-11 min-w-11 px-2 font-mono text-sm phone-landscape:min-w-9 phone-landscape:px-1"
                  disabled={values[stat] === 0}
                  onclick={() => setStat(stat, 0)}
                >
                  0
                </Button>
                <Button
                  variant="quiet"
                  class="h-auto min-h-11 min-w-11 px-2 font-mono text-sm phone-landscape:min-w-9 phone-landscape:px-1"
                  disabled={values[stat] === 32}
                  onclick={() => setStat(stat, 32)}
                >
                  32
                </Button>
                <Button
                  variant="quiet"
                  class="h-auto min-h-11 min-w-11 px-2 font-mono text-sm phone-landscape:min-w-9 phone-landscape:px-1"
                  disabled={delta === 0}
                  aria-label={`Fill remaining EVs into ${stat}`}
                  title={delta === 0
                    ? undefined
                    : delta > 0
                      ? `Add ${delta} EVs to ${stat}`
                      : `Remove ${-delta} EVs from ${stat}`}
                  onclick={() => setStat(stat, target)}
                >
                  {delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : 'Fill'}
                </Button>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <input
                aria-label={`${stat} EV slider`}
                type="range"
                min="0"
                max="32"
                step="1"
                value={values[stat]}
                class="range h-11 min-w-0 flex-1 touch-pan-y [--range-thumb-size:16px] range-xs"
                style:--ev-progress={currentVal / 32}
                oninput={(event) =>
                  setStat(stat, event.currentTarget.valueAsNumber)}
                onpointerdown={(event) => startPointer(event, stat)}
                onpointermove={(event) => movePointer(event, stat)}
                onpointerup={finishPointer}
                onpointercancel={finishPointer}
              />
              <input
                id={`set-${stat}-ev`}
                aria-label={`${stat} EV`}
                type="number"
                min="0"
                max="32"
                value={values[stat]}
                class="input min-h-11 w-14 px-1 text-center font-mono text-xs font-semibold input-sm"
                oninput={(event) =>
                  setStat(stat, event.currentTarget.valueAsNumber)}
              />
            </div>
          </div>
        {/each}
      </div>
    </Modal>
  {/if}
</section>
<div class="mt-4 min-w-0 phone-landscape:mt-0">
  {#if spreadSuggestions.rows.length}
    <p class="term flex items-center gap-1 px-0.5">
      Atlas picks
      <HelpButton topic="atlas-picks" label="About Atlas picks" />
    </p>
    <div class="mt-1 flex gap-2.5 px-3" aria-hidden="true">
      <span class="grid flex-1 grid-cols-6 text-center text-tiny font-bold">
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
      </span>
      <span class="size-4 shrink-0"></span>
    </div>
  {/if}
  <SuggestionList
    id="set-spread-suggestions"
    label="EV spread suggestions"
    count={spreadSuggestions.rows.length}
    empty="Choose a Nature to see EV spread suggestions, or adjust EVs manually."
    hasMore={spreadSuggestions.hasMore}
    onshowmore={() => (visibleCatalogCount += 5)}
  >
    {#each spreadSuggestions.rows as option (option.spread + option.nature)}
      {@const evs = parseChampionsSpread(option.spread)}
      {@const changes = spreadChanges(option.spread, spread)}
      <SuggestionRow
        label={'Use ' +
          option.nature +
          ' spread ' +
          option.spread +
          (option.inGame
            ? option.original
              ? ' (original team and in-game set)'
              : ' (in-game set)'
            : option.favorite
              ? ' (favorite team)'
              : '') +
          (changes.length ? ', ' + changes.join(', ').toLowerCase() : '')}
        selected={spread === option.spread}
        onclick={() => {
          if (option.inGame) {
            if (inGameMember) oningame({ kind: 'spread' }, inGameMember);
          } else onspreadchange(option.spread, option.nature);
        }}
      >
        <span class="min-w-0 flex-1 py-1.5">
          <span class="grid grid-cols-6 text-center font-semibold tabular-nums">
            {#each CHAMPIONS_STATS as stat (stat)}
              <span class={evs?.[stat] ? '' : 'font-normal text-muted'}>
                {evs?.[stat] ?? 0}
              </span>
            {/each}
          </span>
          <span class="provenance mt-0.5 block">
            {[option.source, ...changes].filter(Boolean).join(' · ') ||
              'Current spread'}
          </span>
        </span>
        <span class="grid size-4 shrink-0 place-items-center">
          {#if spread === option.spread}
            <Check class="size-4 text-primary" aria-hidden="true" />
          {/if}
        </span>
      </SuggestionRow>
    {/each}
  </SuggestionList>
</div>

<style>
  .range {
    --range-fill: 0;
    --ev-rail: linear-gradient(
      calc(90deg * var(--range-dir, 1)),
      var(--range-progress)
        calc(
          var(--range-thumb-size) / 2 + (100% - var(--range-thumb-size)) *
            var(--ev-progress)
        ),
      var(--range-bg) 0
    );
  }
  .range::-webkit-slider-runnable-track {
    background: var(--ev-rail);
  }
  .range::-moz-range-track {
    background: var(--ev-rail);
  }
</style>
