<script lang="ts">
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import Folder from '@lucide/svelte/icons/folder';
  import Search from '@lucide/svelte/icons/search';
  import { onMount } from 'svelte';
  import Disclosure from '#lib/components/Disclosure.svelte';
  import Modal from '#lib/components/Modal.svelte';
  import { SOURCE_ICONS } from '#lib/components/SourceIcons.svelte';
  import {
    closeHelp,
    help,
    openHelp,
    type HelpTopic,
  } from '#lib/help.svelte.js';
  import { sync } from '#lib/sync.svelte.js';

  const helpSeenKey = 'champions-atlas:help-seen:v1';
  const topics: {
    id: HelpTopic;
    title: string;
    body: string;
    legend?: true;
  }[] = [
    {
      id: 'regulation',
      title: 'Regulation',
      body: "The season's rules. They decide which Pokémon are allowed.",
    },
    {
      id: 'custom-rules',
      title: 'Possible custom rules',
      body: "Some tournaments set their own rules: top Pokémon banned, one Pokémon required, Megas only. Atlas leaves those teams out. This tournament's rules page has wording like that, but nobody has checked it yet, so its teams stay listed with this mark. Open the team and tap Tournament rules to judge for yourself.",
    },
    {
      id: 'evs',
      title: 'EVs',
      body: 'Stat points: 66 per Pokémon, up to 32 in one stat.',
      legend: true,
    },
    {
      id: 'ev-spreads',
      title: 'EV spreads',
      body: "Some shared teams don't list EVs. Open Filters and turn on With EVs only to list only teams where all six Pokémon have them.",
    },
    {
      id: 'nature',
      title: 'Nature',
      body: 'Raises one stat by 10% and lowers another.',
      legend: true,
    },
    {
      id: 'atlas-picks',
      title: 'Atlas picks',
      body: "Spreads other players use on this Pokémon, ranked by Atlas: teams like yours first, then sets with the same item, then results and popularity. The original team's spread and your favorites' spreads sit on top. With none on record, Atlas suggests a simple build, labelled Inferred. In each spread, the numbers that differ from yours are bold, and the line under them says what that changes.",
      legend: true,
    },
    {
      id: 'benchmarks',
      title: 'Benchmarks',
      body: "What a spread does against the 20 most used Pokémon in the current regulation, each on its most common set: the fastest one it outspeeds and the slowest one it doesn't, the hardest hit it survives and the weakest one it doesn't, and the bulkiest ones it knocks out in one hit and in two. Tap them to see every matchup, or search for any other Pokémon.",
    },
    {
      id: 'vp',
      title: 'VP',
      body: 'The in-game cost of changing a Pokémon. Estimated spend is roughly what this team would cost you. Details a team leaves out are priced from the most common catalog set.',
    },
    {
      id: 'in-game',
      title: 'In-game set',
      body: 'How a Pokémon is built in your game right now.',
    },
    {
      id: 'replica',
      title: 'Replica code',
      body: 'Enter it under Replica Teams in the game to copy a team.',
    },
    {
      id: 'current-team',
      title: 'Current team',
      body: "The team you're playing now, one per format. It stays first in Saved, and its Pokémon are recorded as your in-game sets.",
    },
    {
      id: 'share-import',
      title: 'Share to Atlas',
      body: "From a Poképaste page or a YouTube video, use Share → Champion's Atlas, then open Champion's Atlas to finish importing.",
    },
  ];
  const tabs = [
    { icon: Search, name: 'Browse', text: 'Find teams players shared.' },
    { icon: Folder, name: 'Saved', text: 'Edit your teams and track wins.' },
    { icon: Bookmark, name: 'Wishlist', text: 'Bookmark teams to try.' },
  ];
  const topic = $derived(topics.find(({ id }) => id === help.topic));

  onMount(() => {
    try {
      if (localStorage.getItem(helpSeenKey)) return;
      localStorage.setItem(helpSeenKey, '1');
    } catch {
      return;
    }
    openHelp();
  });
</script>

{#snippet email()}<a
    class="link"
    rel="external"
    href="mailto:maxward4@gmail.com"
  >
    maxward4@gmail.com
  </a>{/snippet}

{#if help.open}
  <Modal
    title={topic?.title ?? 'How it works'}
    closeLabel="Close"
    onclose={closeHelp}
  >
    {#if topic}
      <p class="text-body leading-relaxed">{topic.body}</p>
      {#if topic.legend}
        <ul class="mt-3 space-y-2">
          {#each SOURCE_ICONS as { key, icon: Icon, name } (key)}
            <li class="flex items-center gap-3">
              <Icon
                class="size-4 shrink-0 text-base-content/70 {key === 'favorite'
                  ? 'fill-current'
                  : ''}"
                aria-hidden="true"
              />
              <p class="text-sm leading-tight font-bold">{name}</p>
            </li>
          {/each}
        </ul>
      {/if}
      {#if help.rows.length}
        <ul class="mt-3 space-y-2" aria-label="Cost by Pokémon">
          {#each help.rows as row, index (index)}
            <li>
              <p
                class="flex justify-between gap-3 text-sm leading-tight font-bold"
              >
                <span class="wrap-anywhere">{row.label}</span>
                <span class="shrink-0 tabular-nums">{row.value}</span>
              </p>
              <p class="text-sm text-base-content/70">{row.note}</p>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <ul class="space-y-3">
        {#each tabs as { icon: Icon, name, text } (name)}
          <li class="flex items-center gap-3">
            <Icon
              class="size-5 shrink-0 text-base-content/70"
              aria-hidden="true"
            />
            <div>
              <p class="leading-tight font-bold">{name}</p>
              <p class="text-sm text-base-content/70">{text}</p>
            </div>
          </li>
        {/each}
      </ul>
      <Disclosure label="Glossary" class="mt-3">
        <dl class="space-y-2 pb-2">
          {#each topics as { id, title, body } (id)}
            <div>
              <dt class="font-bold">{title}</dt>
              <dd class="text-sm text-base-content/70">{body}</dd>
            </div>
          {/each}
        </dl>
      </Disclosure>
      <Disclosure label="About">
        <div class="space-y-2 text-sm text-base-content/70">
          <p>
            Independent fan project, not affiliated with Nintendo, Game Freak,
            or The Pokémon Company.
          </p>
          {#if sync.configured}
            <p>
              Your teams sync to your account. No ads or analytics. Sync errors
              are reported to help fix problems. To delete your account, open
              Settings from the account menu.
            </p>
          {:else}
            <p>Everything you save stays on this device.</p>
          {/if}
          <p>Feedback: {@render email()}</p>
          <p class="provenance">Version {__APP_VERSION__}</p>
        </div>
      </Disclosure>
    {/if}
  </Modal>
{/if}
