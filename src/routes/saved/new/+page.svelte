<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '#lib/components/ui/button/index.js';
  import { newCustomTeam, saveTeam } from '#lib/workbench.js';
  import { catalogState } from '#lib/catalog-runtime.svelte.js';
  import { pushNow } from '#lib/sync.svelte.js';
  import { teamStore } from '#lib/team-db.js';
  let name = $state('');
  let paste = $state('');
  let message = $state('');

  async function save(event: SubmitEvent) {
    event.preventDefault();
    try {
      const saved = newCustomTeam(
        name,
        catalogState.catalog.currentRegulation,
        paste,
        catalogState.format
      );
      await saveTeam(teamStore, saved);
      void pushNow();
      await goto(resolve(`saved?team=${encodeURIComponent(saved.id)}`));
    } catch (error) {
      message =
        error instanceof Error
          ? error.message
          : 'Could not save this team. Existing saved teams were not replaced.';
    }
  }
</script>

<svelte:head><title>Add custom team — Champion's Atlas</title></svelte:head>
<main id="main" class="app-container py-8 sm:py-12">
  <header class="border-b pb-4">
    <div>
      <h1
        class="font-display text-title leading-tight font-bold tracking-tight wrap-break-word sm:text-4xl"
      >
        Add custom team
      </h1>
      <p
        class="mt-1.5 max-w-[58ch] text-body leading-relaxed text-base-content/70"
      >
        Build your team in
        <a
          class="text-primary underline"
          href="https://play.pokemonshowdown.com/teambuilder"
          rel="external noreferrer"
          target="_blank"
        >
          Pokémon Showdown Teambuilder
        </a>, then paste its exported text.
      </p>
    </div>
  </header>

  <form aria-label="Custom team import" class="mt-6 max-w-3xl" onsubmit={save}>
    <label class="term block">
      Team name
      <input
        class="input mt-2 min-h-11 w-full"
        maxlength="200"
        required
        bind:value={name}
      />
    </label>
    <label class="term mt-6 block">
      Team text
      <span class="plate mt-2 block border-base-content/55">
        <textarea
          class="textarea min-h-96 w-full border-0 p-3 font-mono text-xs leading-5"
          maxlength="50000"
          required
          bind:value={paste}></textarea>
      </span>
    </label>
    <div class="mt-4 flex flex-wrap items-center gap-3">
      <Button type="submit" variant="primary">Save custom team</Button>
      <p class="provenance">
        Saved on this device as a Regulation {catalogState.catalog
          .currentRegulation}
        {catalogState.format} team. The app does not check legality.
      </p>
    </div>
  </form>
  {#if message}
    <p
      role="alert"
      class="mt-4 text-body"
      style="color: var(--color-error-content)"
    >
      {message}
    </p>
  {/if}
</main>
