<script lang="ts">
  import CircleQuestionMark from '@lucide/svelte/icons/circle-question-mark';
  import { Button } from '#lib/components/ui/button/index.js';
  import { openHelp, type HelpRow, type HelpTopic } from '#lib/help.svelte.js';

  interface Props {
    topic?: HelpTopic | null;
    rows?: HelpRow[];
    label: string;
    class?: string;
  }

  let {
    topic = null,
    rows = [],
    label,
    class: className = 'size-7 p-0 max-md:size-7 hit-area',
  }: Props = $props();
</script>

<Button
  variant="quiet"
  size="icon-compact"
  class={className}
  aria-label={label}
  aria-haspopup="dialog"
  onpointerdown={(event) => event.preventDefault()}
  onclick={() => openHelp(topic, rows)}
>
  <CircleQuestionMark class="size-4" aria-hidden="true" />
</Button>
