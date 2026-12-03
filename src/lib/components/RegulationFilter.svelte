<script lang="ts">
  import { regulationOptions } from '#lib/regulation-filter.js';

  let {
    teams,
    selected,
    onchange,
  }: {
    teams: readonly { regulation: string }[];
    selected: readonly string[];
    onchange: (selected: string[]) => void;
  } = $props();

  const options = $derived(regulationOptions(teams, selected));
</script>

{#if options.length > 1 || selected.length}
  <fieldset>
    <legend class="term">Regulation</legend>
    <div class="flex flex-wrap gap-x-5">
      {#each options as regulation (regulation)}
        <label class="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            class="size-5 accent-primary"
            checked={selected.includes(regulation)}
            onchange={(event) => {
              const on = event.currentTarget.checked;
              onchange(
                options.filter((option) =>
                  option === regulation ? on : selected.includes(option)
                )
              );
            }}
          />
          <span class="font-semibold">{regulation}</span>
        </label>
      {/each}
    </div>
  </fieldset>
{/if}
