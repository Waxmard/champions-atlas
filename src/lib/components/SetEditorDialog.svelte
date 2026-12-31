<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { lockBodyScroll } from '#lib/dialog-scroll-lock.js';
  import { dialogOut } from '#lib/motion.js';

  interface Props {
    label: string;
    ondismiss: () => void;
    onopen: () => void;
    onclosed?: () => void;
    children: Snippet;
  }

  let { label, ondismiss, onopen, onclosed, children }: Props = $props();

  function open(node: HTMLDialogElement) {
    const restoreScroll = lockBodyScroll();
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.matches('input, textarea, select')
    )
      active.blur();
    node.showModal();
    void tick().then(() => onopen());
    return () => {
      if (node.open) node.close();
      restoreScroll();
      onclosed?.();
    };
  }
</script>

<dialog
  {@attach open}
  out:dialogOut
  oncancel={(e) => (e.preventDefault(), ondismiss())}
  onclick={(e) => {
    if (e.target === e.currentTarget) ondismiss();
  }}
  aria-label={label}
  class="dialog-motion fixed inset-0 z-50 m-auto flex h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-h-[46rem] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 p-0 text-base-content shadow-xl phone-landscape:w-[calc(100%-2rem-env(safe-area-inset-left)-env(safe-area-inset-right))] phone-landscape:max-w-4xl"
>
  {@render children()}
</dialog>
