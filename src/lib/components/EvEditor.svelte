<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ChevronsDown from '@lucide/svelte/icons/chevrons-down';
  import ChevronsUp from '@lucide/svelte/icons/chevrons-up';
  import X from '@lucide/svelte/icons/x';
  import HelpButton from '#lib/components/HelpButton.svelte';
  import {
    canonicalNature,
    CHAMPIONS_STATS,
    formatChampionsSpread,
    isCompleteSpread,
    natureEffect,
    NATURES,
    type ChampionsSpread,
    type ChampionsStat,
  } from '#lib/paste.js';
  import { normalize, type Member, type Team } from '#lib/catalog.js';
  import SourceIcons from '#lib/components/SourceIcons.svelte';
  import SpreadPicks from '#lib/components/SpreadPicks.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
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
    onspreadchange,
    onspreaddraft,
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
    onspreadchange: (
      spread: string,
      nature?: string | null
    ) => Promise<boolean>;
    onspreaddraft: (spread: string) => void;
    onnaturechange: (nature: string) => void;
    oningame?: (choice: CurrentSetChoice, displayed: Member) => void;
  } = $props();

  const AXES = CHAMPIONS_STATS.slice(1);
  let natureOpen = $state(false);
  const nature = $derived(member.nature || '');
  const neutral = $derived(
    (!natureEffect(nature) && canonicalNature(nature)) || 'Serious'
  );
  const effectLabel = (name: string) => {
    const modifier = natureEffect(name);
    return modifier ? `+${modifier.raised} −${modifier.lowered}` : 'Neutral';
  };
  const natureAt = (raised: ChampionsStat, lowered: ChampionsStat) =>
    raised === lowered
      ? raised === 'Atk'
        ? neutral
        : undefined
      : NATURES.find((name) => {
          const found = natureEffect(name);
          return found?.raised === raised && found.lowered === lowered;
        });
  const optionFor = (name: string) =>
    natureSuggestions.find(({ value }) => normalize(value) === normalize(name));
  function chooseNature(name: string) {
    if (optionFor(name)?.inGame) {
      if (inGameMember) oningame?.({ kind: 'nature' }, inGameMember);
    } else onnaturechange(name);
    natureOpen = false;
  }
  function inputSpread(next: ChampionsSpread) {
    const text = formatChampionsSpread(next);
    if (isCompleteSpread(next)) void onspreadchange(text);
    else onspreaddraft(text);
  }
  const scrollToStart = (node: HTMLElement) =>
    node.scrollIntoView({ block: 'start' });
</script>

{#if natureOpen}
  <section
    aria-label="Nature"
    class="enter-fade grid gap-3"
    {@attach scrollToStart}
  >
    <div>
      <Button
        variant="quiet"
        onpointerdown={(event) => event.preventDefault()}
        onclick={() => (natureOpen = false)}
      >
        Back
      </Button>
    </div>
    <div class="grid grid-cols-[auto_repeat(5,minmax(0,1fr))] gap-1">
      <span></span>
      {#each AXES as lowered (lowered)}
        <span
          class="flex items-center justify-center gap-0.5 text-tiny font-bold text-info-content"
          aria-hidden="true"
        >
          {lowered}<ChevronsDown class="size-3" />
        </span>
      {/each}
      {#each AXES as raised (raised)}
        <span
          class="flex items-center gap-0.5 pe-1 text-tiny font-bold text-error-content"
          aria-hidden="true"
        >
          {raised}<ChevronsUp class="size-3" />
        </span>
        {#each AXES as lowered (lowered)}
          {const name = $derived(natureAt(raised, lowered))}
          {#if name}
            {const option = $derived(optionFor(name))}
            {const active = $derived(normalize(name) === normalize(nature))}
            <button
              type="button"
              class="grid min-h-11 min-w-0 content-center justify-items-center gap-0.5 overflow-hidden rounded-field border text-tiny phone-landscape:min-h-9 phone-landscape:text-detail {active
                ? 'border-primary bg-primary/10 font-bold'
                : 'border-base-300 bg-base-200 font-semibold'}"
              aria-pressed={active}
              aria-label={`Use ${name} nature${
                option?.original
                  ? option.inGame
                    ? ' (original and in-game)'
                    : ' (original)'
                  : option?.inGame
                    ? ' (in-game)'
                    : option?.favorite
                      ? ' (favorite)'
                      : ''
              }`}
              onpointerdown={(event) => event.preventDefault()}
              onclick={() => chooseNature(name)}
            >
              <span>{name}</span>
              {#if option?.original || option?.inGame || option?.favorite}
                <span class="flex gap-0.5 text-muted">
                  <SourceIcons
                    original={!!option.original}
                    inGame={!!option.inGame}
                    favorite={!!option.favorite}
                  />
                </span>
              {/if}
            </button>
          {:else}
            <span></span>
          {/if}
        {/each}
      {/each}
    </div>
  </section>
{:else}
  {#key normalize(nature)}
    <SpreadPicks
      {member}
      {currentRegulation}
      {teams}
      {teammates}
      {originalMember}
      {inGameMember}
      {favoriteMembers}
      {onspreadchange}
      {oningame}
      onspreadinput={inputSpread}
    >
      {#snippet natureRow()}
        <div class="flex min-h-11 items-center gap-1">
          <button
            type="button"
            class="field min-w-0 flex-1 items-center gap-2 text-start"
            aria-label="Change nature"
            onclick={() => (natureOpen = true)}
          >
            <span class="term">Nature</span>
            <span class="shrink-0 text-sm font-semibold">
              {nature || 'No nature'}
            </span>
            {#if nature}
              <span class="provenance min-w-0 flex-1 truncate">
                {effectLabel(nature)}
              </span>
            {/if}
            <ChevronRight
              class="ms-auto size-4 shrink-0 text-muted"
              aria-hidden="true"
            />
          </button>
          <HelpButton topic="nature" label="About natures" />
          {#if nature}
            <Button
              variant="quiet"
              size="icon-compact"
              class="-me-2"
              aria-label="Clear nature"
              onpointerdown={(event) => event.preventDefault()}
              onclick={() => {
                onnaturechange('');
                (document.activeElement as HTMLElement | null)?.blur();
              }}
            >
              <X class="size-4" />
            </Button>
          {/if}
        </div>
      {/snippet}
    </SpreadPicks>
  {/key}
{/if}
