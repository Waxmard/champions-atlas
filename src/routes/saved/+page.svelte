<script lang="ts">
  import { resolve } from '$app/paths';
  import Plus from '@lucide/svelte/icons/plus';
  import CollectionPage from '#lib/components/CollectionPage.svelte';
  import CurrentSetPrompt from '#lib/components/CurrentSetPrompt.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import {
    orderedSaved,
    removeSavedTeam,
    reorderSaved,
    setCurrentTeam,
    setTeamFavorite,
  } from '#lib/team-collections.js';
</script>

{#snippet addAction(className: string)}
  <Button href={resolve('saved/new')} variant="quiet" class={className}>
    <Plus class="size-4" aria-hidden="true" />
    <span>Add custom team</span>
  </Button>
{/snippet}

<CollectionPage
  collection="saved"
  orderTeams={orderedSaved}
  reorderTeams={reorderSaved}
  removeTeam={removeSavedTeam}
  setFavorite={setTeamFavorite}
  setCurrent={setCurrentTeam}
  {addAction}
  tagline="Edit your teams and track wins."
  emptyTitle="No saved teams yet"
  empty="Choose Save on a team in Browse or Wishlist, or add a custom team."
/>
<CurrentSetPrompt />
