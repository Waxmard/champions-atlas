<script lang="ts">
  import {
    CHAMPIONS_STATS,
    natureEffect,
    parseChampionsSpread,
  } from '#lib/paste.js';

  const ZERO_SPREAD = {
    HP: 0,
    Atk: 0,
    Def: 0,
    SpA: 0,
    SpD: 0,
    Spe: 0,
  } as const;

  let { spread, nature }: { spread: string | null; nature: string | null } =
    $props();
  const effect = $derived(natureEffect(nature));
  const values = $derived(
    spread?.trim() ? parseChampionsSpread(spread) : ZERO_SPREAD
  );
</script>

{#if values === null}
  <span
    class="line-clamp-2 text-detail wrap-anywhere tabular-nums"
    title={spread}
  >
    {spread}
  </span>
{:else}
  <span
    class="grid w-full grid-cols-6 text-center"
    title={nature ? `${nature} nature` : undefined}
  >
    {#each CHAMPIONS_STATS as stat (stat)}
      {@const tone =
        effect?.raised === stat
          ? 'raised'
          : effect?.lowered === stat
            ? 'lowered'
            : ''}
      <span class="min-w-0">
        <span
          class="block text-tiny leading-[1.4] font-bold {tone === 'raised'
            ? 'text-error-content'
            : tone === 'lowered'
              ? 'text-info-content'
              : 'text-muted'}"
        >
          {stat}{#if tone}<span class="sr-only">, {tone} by nature</span>{/if}
        </span>
        <span class="block text-detail tabular-nums">
          <span class={values[stat] ? '' : 'text-muted'}>
            {values[stat]}
          </span>{#if tone}<span
              aria-hidden="true"
              class="text-micro font-bold {tone === 'raised'
                ? 'text-error-content'
                : 'text-info-content'}"
            >
              {tone === 'raised' ? '↑' : '↓'}
            </span>{/if}
        </span>
        <span
          aria-hidden="true"
          class="mx-auto mt-0.5 block h-1 w-full rounded-full bg-base-200"
        >
          <span
            class="block h-full rounded-full {tone === 'raised'
              ? 'bg-error-content'
              : tone === 'lowered'
                ? 'bg-info-content'
                : 'bg-muted'}"
            style:width="{(values[stat] / 32) * 100}%"
          ></span>
        </span>
      </span>
    {/each}
  </span>
{/if}
<span class="sr-only">
  {nature?.trim() ? `Nature: ${nature}` : 'Unknown nature'}
</span>
