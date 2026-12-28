<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { lockBodyScroll } from '#lib/dialog-scroll-lock.js';
  import { dialogOut } from '#lib/motion.js';

  interface Props {
    title: string;
    onclose: () => void;
    closeLabel?: 'Done' | 'Close';
    tall?: boolean;
    onback?: () => void;
    actions?: Snippet<[() => void]>;
    children: Snippet;
  }

  let {
    title,
    onclose,
    closeLabel = 'Done',
    tall = false,
    onback,
    actions,
    children,
  }: Props = $props();
  const id = $props.id();
  let heading = $state<HTMLHeadingElement>();

  function close() {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    onclose();
  }

  async function goBack() {
    onback?.();
    await tick();
    if (document.activeElement === document.body)
      heading?.focus({ preventScroll: true });
  }

  function openDialog(node: HTMLDialogElement) {
    const active = document.activeElement;
    const opener =
      active instanceof HTMLElement &&
      !active.matches('input, textarea, select')
        ? active
        : null;
    if (!opener && active instanceof HTMLElement) active.blur();
    const restoreScroll = lockBodyScroll();
    node.showModal();
    void tick().then(() => {
      if (node.open) heading?.focus({ preventScroll: true });
    });
    return {
      destroy() {
        if (node.open) node.close();
        restoreScroll();
        void tick().then(() => {
          if (opener?.isConnected) opener.focus({ preventScroll: true });
        });
      },
    };
  }
</script>

<dialog
  use:openDialog
  out:dialogOut
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  onclick={(event) => {
    if (event.target === event.currentTarget) close();
  }}
  aria-labelledby={id}
  class="dialog-motion fixed inset-0 z-50 m-auto flex max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 p-0 text-base-content shadow-xl phone-landscape:w-[calc(100%-2rem-env(safe-area-inset-left)-env(safe-area-inset-right))] phone-landscape:max-w-3xl {tall
    ? 'h-full'
    : ''}"
>
  <header
    class="flex shrink-0 items-center gap-2 border-b border-base-300 px-4 py-3 phone-landscape:py-2"
  >
    <h2
      {id}
      bind:this={heading}
      tabindex="-1"
      class="min-w-0 flex-1 font-display text-lg leading-tight font-semibold tracking-tight wrap-anywhere"
    >
      {title}
    </h2>
    {#if onback}
      <Button
        variant="quiet"
        class="-my-3 -me-3 min-h-11 shrink-0 phone-landscape:min-h-9"
        onclick={goBack}
      >
        Back
      </Button>
    {/if}
  </header>
  <div
    class="min-h-0 flex-auto overflow-y-auto overscroll-contain p-4 phone-landscape:py-2"
  >
    {@render children()}
  </div>
  <footer
    class="flex shrink-0 flex-wrap justify-end gap-2 border-t border-base-300 px-4 py-3 phone-landscape:py-2"
  >
    {#if actions}
      {@render actions(close)}
    {:else}
      <Button
        variant={closeLabel === 'Close' ? 'quiet' : 'primary'}
        onclick={close}
      >
        {closeLabel}
      </Button>
    {/if}
  </footer>
</dialog>

<style>
  dialog::backdrop {
    overflow: hidden;
    overscroll-behavior: contain;
  }
</style>
