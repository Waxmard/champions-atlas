<script lang="ts">
  import ChevronsDown from '@lucide/svelte/icons/chevrons-down';
  import ChevronsUp from '@lucide/svelte/icons/chevrons-up';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import { championsStat } from '#lib/battle-forms.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    balanceChampionsStat,
    CHAMPIONS_STATS,
    natureEffect,
    type ChampionsSpread,
    type ChampionsStat,
  } from '#lib/paste.js';
  import { swipeKind } from '#lib/swipe.js';
  import { later } from '#lib/timers.js';

  let {
    pokemon,
    nature,
    values,
    ondrag,
    oninput,
  }: {
    pokemon: string;
    nature: string;
    values: ChampionsSpread;
    ondrag: (next: ChampionsSpread) => void;
    oninput: (next: ChampionsSpread) => void;
  } = $props();

  let selected = $state<ChampionsStat | null>(null);
  const effect = $derived(natureEffect(nature));
  const cap = (stat: ChampionsStat) =>
    Math.max(values[stat], balanceChampionsStat(values, stat)[stat]);
  const withStat = (stat: ChampionsStat, value: number): ChampionsSpread => ({
    ...values,
    [stat]: Math.max(0, Math.min(cap(stat), Math.round(value) || 0)),
  });
  const quick =
    'h-auto min-h-11 min-w-11 px-2 font-mono text-sm phone-landscape:min-h-9 phone-landscape:min-w-9 phone-landscape:px-1';
  function drag(event: PointerEvent, stat: ChampionsStat) {
    const input = event.currentTarget as HTMLInputElement;
    const rect = input.getBoundingClientRect();
    if (!rect.width) return;
    const fraction = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width)
    );
    ondrag(
      withStat(
        stat,
        32 *
          (getComputedStyle(input).direction === 'rtl'
            ? 1 - fraction
            : fraction)
      )
    );
  }
  function startPointer(event: PointerEvent, stat: ChampionsStat) {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLInputElement).setPointerCapture(
      event.pointerId
    );
    drag(event, stat);
  }
  function movePointer(event: PointerEvent, stat: ChampionsStat) {
    if (
      (event.currentTarget as HTMLInputElement).hasPointerCapture(
        event.pointerId
      )
    )
      drag(event, stat);
  }
  function finishPointer(event: PointerEvent) {
    const input = event.currentTarget as HTMLInputElement;
    if (!input.hasPointerCapture(event.pointerId)) return;
    input.releasePointerCapture(event.pointerId);
    oninput(values);
  }
  const step = 5;
  let gesture: {
    id: number;
    x: number;
    y: number;
    from: number;
    active: boolean;
  } | null = null;

  function toggle(stat: ChampionsStat) {
    if (gesture?.active) return;
    selected = selected === stat ? null : stat;
  }
  function startRow(event: PointerEvent, stat: ChampionsStat) {
    gesture =
      event.isPrimary && event.button === 0
        ? {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            from: values[stat],
            active: false,
          }
        : null;
  }
  function moveRow(event: PointerEvent, stat: ChampionsStat) {
    const current = gesture;
    if (!current || current.id !== event.pointerId) return;
    const row = event.currentTarget as HTMLButtonElement;
    if (!current.active) {
      const dx = event.clientX - current.x;
      const dy = event.clientY - current.y;
      const kind = swipeKind(dx, dy);
      if (!kind) return;
      if (
        (kind !== 'left' && kind !== 'right') ||
        Math.abs(dx) < 2 * Math.abs(dy)
      ) {
        gesture = null;
        return;
      }
      row.setPointerCapture(event.pointerId);
      current.x = event.clientX;
      current.active = true;
      selected = stat;
    }
    const dx = event.clientX - current.x;
    ondrag(
      withStat(
        stat,
        current.from +
          (getComputedStyle(row).direction === 'rtl' ? -dx : dx) / step
      )
    );
  }
  function finishRow(event: PointerEvent) {
    const current = gesture;
    if (!current || current.id !== event.pointerId) return;
    if (!current.active) {
      gesture = null;
      return;
    }
    const row = event.currentTarget as HTMLButtonElement;
    if (row.hasPointerCapture(event.pointerId))
      row.releasePointerCapture(event.pointerId);
    oninput(values);
    later(() => {
      if (gesture === current) gesture = null;
    }, 0);
  }
</script>

<ul class="grid gap-1.5 phone-landscape:gap-1">
  {#each CHAMPIONS_STATS as stat (stat)}
    {const open = $derived(selected === stat)}
    {const tone = $derived(
      effect?.raised === stat
        ? 'raised'
        : effect?.lowered === stat
          ? 'lowered'
          : ''
    )}
    {const real = $derived(championsStat(pokemon, stat, values[stat], nature))}
    {const fill = $derived(
      tone === 'raised'
        ? 'bg-error-content'
        : tone === 'lowered'
          ? 'bg-info-content'
          : 'bg-primary'
    )}
    <li
      class="flex flex-wrap items-center gap-x-2 rounded-field border px-2 {open
        ? 'border-primary bg-primary/10'
        : 'border-base-300 bg-base-200'}"
    >
      <button
        type="button"
        class="flex min-h-11 min-w-0 flex-1 touch-pan-y items-center gap-2 text-start *:pointer-events-none phone-landscape:min-h-9 {open
          ? 'phone-landscape:flex-none'
          : ''}"
        aria-expanded={open}
        aria-label={`Adjust ${stat} EVs`}
        onclick={() => toggle(stat)}
        onpointerdown={(event) => startRow(event, stat)}
        onpointermove={(event) => moveRow(event, stat)}
        onpointerup={finishRow}
        onpointercancel={finishRow}
      >
        <span class="term w-8 shrink-0 text-base-content">{stat}</span>
        <span class="grid size-4 shrink-0 place-items-center">
          {#if tone === 'raised'}
            <ChevronsUp class="size-4 text-error-content" aria-hidden="true" />
          {:else if tone === 'lowered'}
            <ChevronsDown class="size-4 text-info-content" aria-hidden="true" />
          {/if}
        </span>
        {#if tone}<span class="sr-only">, {tone} by nature</span>{/if}
        {#if real !== null}
          <span class="value w-9 shrink-0 text-end font-semibold">{real}</span>
        {/if}
        {#if !open}
          <span
            class="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-base-300"
            aria-hidden="true"
          >
            <span
              class="block h-full {fill}"
              style:width="{(values[stat] / 32) * 100}%"
            ></span>
          </span>
        {/if}
      </button>
      {#if open}
        {const target = $derived(balanceChampionsStat(values, stat))}
        {const delta = $derived(target[stat] - values[stat])}
        <span class="flex shrink-0 items-center gap-1">
          <Button
            variant="quiet"
            class={quick}
            aria-label={`Set ${stat} EVs to 0`}
            disabled={values[stat] === 0}
            onclick={() => oninput(withStat(stat, 0))}
          >
            0
          </Button>
          <Button
            variant="quiet"
            class={quick}
            aria-label={`Fill remaining EVs into ${stat}`}
            disabled={delta === 0}
            onclick={() => oninput(target)}
          >
            {delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : 'Fill'}
          </Button>
        </span>
        <div
          class="order-last flex basis-full items-center gap-1 pb-1.5 phone-landscape:order-none phone-landscape:flex-1 phone-landscape:basis-0 phone-landscape:pb-0"
        >
          <Button
            variant="quiet"
            size="icon-compact"
            aria-label={`Decrease ${stat} EV`}
            disabled={values[stat] === 0}
            onclick={() => oninput(withStat(stat, values[stat] - 1))}
          >
            <Minus />
          </Button>
          <span class="relative h-3 min-w-0 flex-1 rounded-sm bg-base-300">
            <span
              class="block h-full rounded-sm {fill}"
              style:width="{(values[stat] / 32) * 100}%"
            ></span>
            <span
              class="absolute inset-0 phone-landscape:hidden"
              aria-hidden="true"
              style="background: repeating-linear-gradient(90deg, transparent 0 calc(100% / 32 - 1px), var(--color-base-100) calc(100% / 32 - 1px) calc(100% / 32))"
            ></span>
            <input
              type="range"
              min="0"
              max="32"
              step="1"
              value={values[stat]}
              aria-label={`${stat} EV slider`}
              class="absolute inset-x-0 -inset-y-4 m-0 h-auto w-full cursor-pointer touch-pan-y opacity-0"
              oninput={(event) => {
                oninput(withStat(stat, event.currentTarget.valueAsNumber));
                event.currentTarget.value = String(values[stat]);
              }}
              onpointerdown={(event) => startPointer(event, stat)}
              onpointermove={(event) => movePointer(event, stat)}
              onpointerup={finishPointer}
              onpointercancel={finishPointer}
            />
          </span>
          <Button
            variant="quiet"
            size="icon-compact"
            aria-label={`Increase ${stat} EV`}
            disabled={values[stat] >= cap(stat)}
            onclick={() => oninput(withStat(stat, values[stat] + 1))}
          >
            <Plus />
          </Button>
        </div>
      {/if}
      <span class="value w-6 shrink-0 text-end font-bold">{values[stat]}</span>
    </li>
  {/each}
</ul>
