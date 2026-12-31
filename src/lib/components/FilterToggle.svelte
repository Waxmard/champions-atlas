<script lang="ts">
  import HelpButton from '#lib/components/HelpButton.svelte';
  import type { HelpTopic } from '#lib/help.svelte.js';

  let {
    label,
    topic,
    help,
    pressed,
    onchange,
  }: {
    label: string;
    topic: HelpTopic;
    help: string;
    pressed: boolean;
    onchange: (pressed: boolean) => void;
  } = $props();
</script>

<div class="flex items-center gap-1">
  <label class="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
    <input
      type="checkbox"
      class="size-5 accent-primary"
      checked={pressed}
      onchange={(event) => onchange(event.currentTarget.checked)}
    />
    <span class="font-semibold">{label}</span>
  </label>
  <HelpButton {topic} label={help} />
</div>
