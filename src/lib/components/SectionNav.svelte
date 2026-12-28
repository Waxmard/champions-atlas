<script lang="ts" generics="T extends string">
  import { twMerge } from '#lib/tw.js';

  let {
    sections,
    view,
    onswitch,
    onpointerdown,
    class: className = '',
  }: {
    sections: { id: T; label: string }[];
    view: T;
    onswitch: (view: T) => void;
    onpointerdown?: (event: PointerEvent) => void;
    class?: string;
  } = $props();
</script>

<nav aria-label="Set sections" class={twMerge('flex gap-1', className)}>
  {#each sections as { id, label } (id)}
    <button
      type="button"
      class="nav-pill flex-1 px-1 transition-[scale] duration-150 active:scale-95 {view ===
      id
        ? 'bg-info text-info-content'
        : 'text-muted hover:bg-base-200 hover:text-base-content focus-visible:bg-base-200'}"
      aria-current={view === id ? 'page' : undefined}
      {onpointerdown}
      onclick={() => onswitch(id)}
    >
      {label}
    </button>
  {/each}
</nav>
