<script lang="ts">
  import Disclosure from './Disclosure.svelte';
  import PokemonPicker from './PokemonPicker.svelte';
  import SpeciesLabel from './SpeciesLabel.svelte';
  import RemovableChip from './RemovableChip.svelte';
  import { notifiablePokemon } from '#lib/rosters.js';
  import { pokemonId } from '#lib/pokemon-names.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import { teamFormat, type BattleFormat } from '#lib/battle-format.js';
  import {
    readNotificationSettings,
    writeNotificationSettings,
    type NotificationSettings,
  } from '#lib/catalog-news.js';
  import { syncPushToken } from '#lib/sync.svelte.js';

  let settings = $state.raw(readNotificationSettings(localStorage));
  let busy = $state(false);
  let message = $state('');

  const available = $derived.by(() => {
    const chosen = new Set(settings.pokemon.map(pokemonId));
    return notifiablePokemon(
      catalogState.all.teams.filter((team) => settings[teamFormat(team)]),
      catalogState.catalog.currentRegulation
    ).filter((name) => !chosen.has(pokemonId(name)));
  });

  async function save(next: NotificationSettings) {
    const previous = settings;
    busy = true;
    message = '';
    try {
      settings = next;
      writeNotificationSettings(localStorage, next);
      const result = await syncPushToken();
      if (
        ((next.newTeams && !previous.newTeams) ||
          next.pokemon.length > previous.pokemon.length) &&
        !(result?.granted && result.token)
      ) {
        settings = previous;
        writeNotificationSettings(localStorage, previous);
        if (result?.token) await syncPushToken();
        message =
          result && !result.granted
            ? 'Notifications are turned off for this app. Allow them in iPhone Settings, then turn this on again.'
            : 'Notifications could not be turned on. Try again.';
      }
    } catch {
      settings = readNotificationSettings(localStorage);
      message = 'This setting could not be saved.';
    } finally {
      busy = false;
    }
  }
</script>

{#snippet option(
  key: 'newTeamsWithoutEvs' | 'pokemonWithoutEvs' | BattleFormat,
  label: string,
  off: boolean,
  inset: boolean
)}
  <label
    class={[
      'flex min-h-11 items-center gap-3',
      inset && 'ps-8',
      busy || off
        ? 'cursor-not-allowed text-base-content/60'
        : 'cursor-pointer',
    ]}
  >
    <input
      type="checkbox"
      class="size-5 accent-primary"
      checked={settings[key]}
      disabled={busy || off}
      onchange={(event) =>
        void save({ ...settings, [key]: event.currentTarget.checked })}
    />
    <span>{label}</span>
  </label>
{/snippet}

<div>
  {#if message}
    <p
      role="alert"
      class="pb-2 text-sm"
      style="color: var(--color-error-content)"
    >
      {message}
    </p>
  {/if}
  <Disclosure label="New teams" status={settings.newTeams ? 'On' : 'Off'}>
    <div class="pb-2">
      <label class="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          class="size-5 accent-primary"
          checked={settings.newTeams}
          disabled={busy}
          onchange={(event) =>
            void save({ ...settings, newTeams: event.currentTarget.checked })}
        />
        <span class="min-w-0">
          <span class="block font-semibold">Notify me</span>
          <span class="provenance block">
            When teams are added to the current regulation.
          </span>
        </span>
      </label>
      {@render option(
        'newTeamsWithoutEvs',
        'Include teams without EV spreads',
        !settings.newTeams,
        true
      )}
    </div>
  </Disclosure>
  <Disclosure
    label="Teams with your Pokémon"
    status={settings.pokemon.length
      ? `${settings.pokemon.length} Pokémon`
      : 'None'}
  >
    <div class="space-y-2 pb-2">
      <p class="provenance">
        A separate notification when a new team has any of these Pokémon.
      </p>
      <PokemonPicker
        portal={false}
        options={available}
        onselect={(pokemon) =>
          void save({ ...settings, pokemon: [...settings.pokemon, pokemon] })}
        disabled={busy}
        label="Add a Pokémon to notify about"
        placeholder="Add a Pokémon…"
        disabledPlaceholder="Saving…"
      />
      {#if settings.pokemon.length}
        <ul class="flex flex-wrap items-center gap-2">
          {#each settings.pokemon as pokemon (pokemon)}
            <li class="max-w-full min-w-0">
              <RemovableChip
                label={pokemon}
                disabled={busy}
                onremove={() =>
                  void save({
                    ...settings,
                    pokemon: settings.pokemon.filter(
                      (name) => name !== pokemon
                    ),
                  })}
              >
                <SpeciesLabel {pokemon} spriteSize={24} textClass="truncate" />
              </RemovableChip>
            </li>
          {/each}
        </ul>
      {/if}
      {@render option(
        'pokemonWithoutEvs',
        'Include teams without EV spreads',
        settings.pokemon.length === 0,
        true
      )}
    </div>
  </Disclosure>
  <Disclosure
    label="Formats"
    status={[settings.doubles && 'Doubles', settings.singles && 'Singles']
      .filter(Boolean)
      .join(' and ') || 'None'}
  >
    <div class="pb-2">
      <p class="provenance">
        Applies to both kinds of notification. One format always stays on.
      </p>
      {@render option(
        'doubles',
        'Doubles',
        settings.doubles && !settings.singles,
        false
      )}
      {@render option(
        'singles',
        'Singles',
        settings.singles && !settings.doubles,
        false
      )}
    </div>
  </Disclosure>
</div>
