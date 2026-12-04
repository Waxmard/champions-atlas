<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    tagline,
    action,
  }: { title: string; tagline: string; action?: Snippet } = $props();
</script>

<header class="pt-2 phone-landscape:pt-0">
  <div
    class="flex min-h-11 items-center justify-between gap-3 phone-landscape:min-h-0"
  >
    <h1
      class="min-w-0 font-display text-title leading-tight font-bold tracking-tight wrap-break-word sm:text-4xl phone-landscape:sr-only"
    >
      {title}
    </h1>
    {@render action?.()}
  </div>
  <p
    class="mt-0.5 max-w-[58ch] text-body leading-relaxed text-base-content/70 phone-landscape:sr-only"
  >
    {tagline}
  </p>
</header>
