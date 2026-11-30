<script lang="ts">
  import { getTypeIcon } from '#lib/types.js';

  interface Props {
    type: string;
    size?: 'sm' | 'md' | 'lg';
    class?: string;
  }

  let { type, size = 'sm', class: className = '' }: Props = $props();
</script>

<img
  src={getTypeIcon(type)}
  alt={type}
  class="shrink-0 object-contain {size === 'lg'
    ? 'size-6'
    : size === 'md'
      ? 'size-4'
      : 'size-3.5'} {className}"
/>
