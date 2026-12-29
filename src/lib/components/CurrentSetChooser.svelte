<script lang="ts">
  import { resolve } from '$app/paths';
  import Modal from '#lib/components/Modal.svelte';
  import MemberCard from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import type { Member } from '#lib/catalog.js';
  import {
    copiesFor,
    type CurrentSet,
    type TeamScope,
  } from '#lib/current-sets.js';
  import { browsePokemon } from '#lib/pokemon-names.js';
  import { formatVp, setVpCost } from '#lib/vp-cost.js';

  let {
    member,
    sets,
    scope,
    choice = $bindable(''),
    inUse = '',
    onuse,
    onremove,
    onclose,
  }: {
    member: Member;
    sets: readonly CurrentSet[];
    scope: TeamScope;
    choice?: string;
    inUse?: string;
    onuse: (id: string) => void;
    onremove?: () => void;
    onclose: () => void;
  } = $props();

  const name = $derived(browsePokemon(member.pokemon));
</script>

<Modal title={`Choose in-game ${name} set`} {onclose}>
  <p class="provenance">
    {onremove
      ? 'This team will use the set you choose.'
      : 'Recording this team replaces the set you choose.'}
  </p>
  <a
    class="hit-area mt-1 mb-3 inline-flex min-h-7 min-w-0 link items-center text-sm wrap-anywhere"
    href={resolve('in-game-sets')}
  >
    View in-game sets
  </a>
  <div
    class="grid min-w-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,max(9.5rem,45%)),1fr))] items-start gap-3"
  >
    {#each copiesFor(sets, member, scope) as copy, index (copy.id)}
      <label class="relative block min-w-0 cursor-pointer">
        <input
          type="checkbox"
          class="peer sr-only"
          aria-label={`Use ${name} set ${index + 1}`}
          checked={choice === copy.id}
          onchange={() => (choice = choice === copy.id ? '' : copy.id)}
        />
        <div
          class="relative rounded-box peer-checked:ring-2 peer-checked:ring-primary after:pointer-events-none after:absolute after:inset-0 after:rounded-box peer-focus-visible:after:bg-base-content/10"
        >
          <MemberCard member={copy.member} />
        </div>
        <span class="provenance mt-1 block">
          Set {index + 1} · {formatVp(setVpCost(copy.member, member).vp)} of changes
        </span>
      </label>
    {/each}
  </div>
  {#snippet actions()}
    <Button type="button" variant="quiet" class="me-auto" onclick={onclose}>
      Cancel
    </Button>
    {#if onremove}
      <Button
        type="button"
        variant="danger-quiet"
        disabled={!choice}
        onclick={onremove}
      >
        Remove set
      </Button>
    {/if}
    <Button
      type="button"
      variant="primary"
      disabled={!choice || choice === inUse}
      onclick={() => onuse(choice)}
    >
      Use set
    </Button>
  {/snippet}
</Modal>
