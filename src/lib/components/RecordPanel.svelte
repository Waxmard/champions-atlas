<script lang="ts">
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import Modal from '#lib/components/Modal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { recordSummary, type WinLossRecord } from '#lib/team-collections.js';

  interface Props {
    record: WinLossRecord;
    disabled: boolean;
    onstep: (
      key: keyof WinLossRecord,
      step: number,
      played?: boolean
    ) => Promise<boolean>;
    onreset: () => Promise<boolean>;
  }

  let { record, disabled, onstep, onreset }: Props = $props();
  let open = $state(false);
  let editing = $state(false);
  let logged = $state<{ key: keyof WinLossRecord; id: number }>();
  const summary = $derived(recordSummary(record));
  const games = $derived(record.wins + record.losses);
  const digits = $derived(String(Math.max(record.wins, record.losses)).length);
  const scoreSize = $derived(
    digits <= 2 ? 'text-6xl' : digits === 3 ? 'text-4xl' : 'text-3xl'
  );
  const sides = [
    {
      key: 'wins',
      noun: 'win',
      label: 'Win',
      tone: 'bg-success text-success-content',
    },
    {
      key: 'losses',
      noun: 'loss',
      label: 'Loss',
      tone: 'bg-error text-error-content',
    },
  ] as const;

  function toggleEditing() {
    editing = !editing;
    logged = undefined;
  }

  function close() {
    open = editing = false;
    logged = undefined;
  }
  async function step(key: keyof WinLossRecord, by: number, played = false) {
    if (!(await onstep(key, by, played))) return close();
    logged = by > 0 ? { key, id: (logged?.id ?? 0) + 1 } : undefined;
  }
  async function reset() {
    if (!confirm('Reset this record to 0W – 0L?')) return;
    logged = undefined;
    if (!(await onreset())) close();
  }
</script>

<button
  type="button"
  class="plate flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 text-start tabular-nums hover:bg-base-200 focus-visible:bg-base-200"
  aria-haspopup="dialog"
  onclick={() => (open = true)}
>
  <span class="term">Record</span>
  <span class="text-body font-medium">
    <span aria-hidden="true">{summary.text}</span>
    <span class="sr-only">{summary.label}</span>
  </span>
</button>
{#snippet score(key: keyof WinLossRecord)}
  {#key logged?.id}
    <span
      aria-hidden="true"
      class="flex h-16 items-center justify-center font-display leading-none font-bold tracking-tight {scoreSize}"
    >
      <span
        class={{
          win: key === 'wins' && logged?.key === key,
          loss: key === 'losses' && logged?.key === key,
        }}
      >
        {record[key]}
      </span>
    </span>
  {/key}
{/snippet}
{#if open}
  <Modal title="Win–loss record" onclose={close}>
    <div class="tabular-nums">
      <p class="sr-only" role="status">{summary.label}</p>
      <div
        role={editing ? 'group' : undefined}
        aria-label={editing ? 'Edit record' : undefined}
        class="grid grid-cols-2 gap-2"
      >
        {#each sides as { key, noun, label, tone } (key)}
          {#if editing}
            <div class="min-w-0 rounded-box px-2 pt-2 pb-1 {tone}">
              {@render score(key)}
              <div class="flex h-11 items-center justify-between">
                <Button
                  variant="quiet"
                  size="icon-compact"
                  aria-label={`Remove a ${noun}`}
                  disabled={disabled || record[key] === 0}
                  onclick={() => step(key, -1)}
                >
                  <Minus class="size-5" aria-hidden="true" />
                </Button>
                <Button
                  variant="quiet"
                  size="icon-compact"
                  aria-label={`Add a ${noun}`}
                  disabled={disabled || record[key] === 9999}
                  onclick={() => step(key, 1)}
                >
                  <Plus class="size-5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          {:else}
            <button
              type="button"
              class="group min-w-0 cursor-pointer rounded-box px-2 pt-2 pb-1 transition-[filter,scale] hover:brightness-95 focus-visible:brightness-95 not-disabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-base-200 disabled:text-base-content {tone}"
              disabled={disabled || record[key] === 9999}
              onclick={() => step(key, 1, true)}
            >
              {@render score(key)}
              <span
                class="flex h-11 items-center justify-center gap-1.5 text-body font-bold group-disabled:text-base-content/40"
              >
                <Plus class="size-4" aria-hidden="true" />
                {label}
              </span>
            </button>
          {/if}
        {/each}
      </div>
      <p aria-hidden="true" class="term mt-3 text-center">
        {summary.rate === null
          ? 'No games yet'
          : `${summary.rate}% win rate · ${games} ${games === 1 ? 'game' : 'games'}`}
      </p>
      {#if disabled}
        <p class="provenance mt-2 text-center">
          Unavailable while edits are pending or the team changed elsewhere.
        </p>
      {/if}
    </div>
    {#snippet actions(close)}
      <div class="me-auto flex gap-2">
        <Button
          variant="quiet"
          class={editing ? 'bg-base-200 text-base-content' : ''}
          aria-pressed={editing}
          onclick={toggleEditing}
        >
          Edit
        </Button>
        {#if editing}
          <Button
            variant="danger-quiet"
            disabled={disabled || games === 0}
            onclick={reset}
          >
            Reset
          </Button>
        {/if}
      </div>
      <Button variant="primary" onclick={close}>Done</Button>
    {/snippet}
  </Modal>
{/if}

<style>
  .win,
  .loss {
    position: relative;
    isolation: isolate;
  }
  .win {
    animation: win-pop 450ms var(--motion-ease);
  }
  .loss {
    animation: loss-shake 400ms ease-in-out;
  }
  .win::before {
    content: '';
    position: absolute;
    inset: 50% auto auto 50%;
    z-index: -1;
    width: 0.09em;
    height: 0.09em;
    margin: -0.045em;
    border-radius: 50%;
    opacity: 0;
    animation: win-burst 600ms var(--motion-ease);
  }
  @keyframes win-pop {
    40% {
      scale: 1.2;
      translate: 0 -0.06em;
    }
  }
  @keyframes loss-shake {
    20% {
      translate: -0.06em 0;
    }
    40% {
      translate: 0.06em 0;
    }
    60% {
      translate: -0.04em 0;
    }
    80% {
      translate: 0.03em 0;
    }
  }
  @keyframes win-burst {
    from {
      opacity: 1;
      box-shadow:
        0 0 currentColor,
        0 0 currentColor,
        0 0 currentColor,
        0 0 currentColor,
        0 0 currentColor,
        0 0 currentColor,
        0 0 currentColor,
        0 0 currentColor;
    }
    60% {
      opacity: 1;
    }
    to {
      opacity: 0;
      box-shadow:
        0 -0.55em currentColor,
        0.45em -0.4em currentColor,
        0.7em 0 currentColor,
        0.45em 0.4em currentColor,
        0 0.55em currentColor,
        -0.45em 0.4em currentColor,
        -0.7em 0 currentColor,
        -0.45em -0.4em currentColor;
    }
  }
</style>
