<script lang="ts">
  import { getTypeIcon } from '#lib/types.js';

  interface Props {
    type: string;
    size?: 'md' | 'lg';
  }

  let { type, size = 'md' }: Props = $props();
</script>

<img
  src={getTypeIcon(type)}
  alt={type}
  class="shrink-0 object-contain {size === 'lg' ? 'size-6' : 'size-4'}"
/>
